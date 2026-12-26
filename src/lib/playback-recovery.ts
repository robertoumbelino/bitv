export const STALL_TIMEOUT = 3000;
export const RECOVERY_TIMEOUT = 15000;
const MAX_ATTEMPTS = 2;
const MAX_SHARED_BUFFERING = 60000;
const LOW_BUFFER_RESERVE = 15;
const HEALTHY_BUFFER_RESERVE = LOW_BUFFER_RESERVE + 1;
const LOWEST_PLAYABLE_RESERVE = 0;
const RESERVE_TOLERANCE = 0.05;
const DEFAULT_SEGMENT_DURATION = 6;
const MIN_THROUGHPUT_WINDOW = 5000;
const SEGMENT_GRACE = 1000;
const CHECK_INTERVAL = 1000;
const PAUSED_DOWNLOAD_TIMEOUT = 60000;

interface PlaybackSnapshot {
  loadingSharedVideo?: boolean;
  position: number;
  ready: boolean;
  seeking: boolean;
  active: boolean;
  bufferedEnd?: number;
  duration?: number;
  segmentDuration?: number;
  download: "loading" | "idle" | "failed" | "hls";
}

// Observe actual playback progress; a `playing` event alone does not prove recovery.
export function startPlaybackRecovery({
  snapshot,
  recover,
  recovered,
  failed,
  refill,
  now = Date.now,
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}: {
  snapshot: () => PlaybackSnapshot;
  recover: (reason: "stall" | "resume") => void;
  recovered: () => void;
  failed: () => void;
  refill?: () => void;
  now?: () => number;
  schedule?: (callback: () => void, delay: number) => unknown;
  cancel?: (timer: unknown) => void;
}) {
  let timer: unknown;
  let stopped = false;
  let lastPosition = snapshot().position;
  let lastProgress = now();
  let stableSince = now();
  let attempts = 0;
  let recovering = false;
  let lastBufferEnd = snapshot().bufferedEnd;
  let growthWindowStartedAt: number | undefined;
  let growthWindowReserve: number | undefined;
  let decliningSamples = 0;
  let lastBufferGrowth = now();
  let lastSharedGrowth = -Infinity;
  let lastRefill = -Infinity;
  let refillAttempts = 0;
  let pausedQuietSince: number | undefined;

  function tryRefill(time: number) {
    if (!refill || time - lastRefill < 30000 || refillAttempts >= 2) return;
    lastRefill = time;
    refillAttempts++;
    growthWindowStartedAt = undefined;
    growthWindowReserve = undefined;
    decliningSamples = 0;
    try {
      refill();
    } catch {
      /* Let the stall watchdog handle persistent failures. */
    }
  }

  function check() {
    if (stopped) return;
    const state = snapshot();
    const time = now();
    const bufferEnd = state.bufferedEnd;
    const advancing =
      state.ready && !state.seeking && state.position > lastPosition + 0.05;
    const reserve =
      bufferEnd === undefined ? undefined : bufferEnd - state.position;
    const bufferGrew =
      bufferEnd !== undefined &&
      lastBufferEnd !== undefined &&
      bufferEnd > lastBufferEnd + RESERVE_TOLERANCE;
    if (state.loadingSharedVideo && bufferGrew && state.active)
      lastSharedGrowth = time;
    if (bufferGrew && pausedQuietSince !== undefined) pausedQuietSince = time;
    if (bufferGrew || !state.active || state.seeking || !state.ready)
      lastBufferGrowth = time;
    if (
      bufferGrew &&
      reserve !== undefined &&
      reserve >= HEALTHY_BUFFER_RESERVE
    )
      refillAttempts = 0;
    const previousReserve =
      lastBufferEnd === undefined ? undefined : lastBufferEnd - lastPosition;
    const segmentDuration = Math.max(
      1,
      state.segmentDuration || DEFAULT_SEGMENT_DURATION,
    );
    const monitorReserve =
      refill &&
      state.active &&
      advancing &&
      !recovering &&
      bufferEnd !== undefined &&
      reserve !== undefined &&
      Number.isFinite(state.duration) &&
      bufferEnd < state.duration! - 0.5 &&
      reserve > LOWEST_PLAYABLE_RESERVE &&
      reserve <= LOW_BUFFER_RESERVE;
    if (monitorReserve) {
      if (
        previousReserve !== undefined &&
        reserve < previousReserve - RESERVE_TOLERANCE
      )
        decliningSamples++;
    } else {
      growthWindowStartedAt = undefined;
      growthWindowReserve = undefined;
      decliningSamples = 0;
    }
    const timeSinceGrowth = time - lastBufferGrowth;
    const timeUntilExpectedGrowth = Math.max(
      0,
      segmentDuration * 1000 - timeSinceGrowth,
    );
    const reserveAtRisk =
      monitorReserve &&
      decliningSamples >= 2 &&
      reserve * 1000 < timeUntilExpectedGrowth;
    const growthOverdue =
      monitorReserve &&
      timeSinceGrowth >= Math.max(5000, segmentDuration * 1000 + SEGMENT_GRACE);
    let sustainedLoss = false;
    if (monitorReserve && bufferGrew) {
      if (
        growthWindowStartedAt !== undefined &&
        growthWindowReserve !== undefined &&
        time - growthWindowStartedAt >= MIN_THROUGHPUT_WINDOW
      ) {
        const reserveLoss = growthWindowReserve - reserve;
        sustainedLoss =
          decliningSamples >= 2 &&
          reserveLoss > Math.max(0.5, segmentDuration * 0.1);
        if (Math.abs(reserveLoss) <= RESERVE_TOLERANCE) refillAttempts = 0;
        growthWindowStartedAt = time;
        growthWindowReserve = reserve;
        decliningSamples = 0;
      } else {
        growthWindowStartedAt ??= time;
        growthWindowReserve ??= reserve;
      }
    }
    if (reserveAtRisk || growthOverdue || sustainedLoss) tryRefill(time);
    lastBufferEnd = bufferEnd;
    if (!state.active) {
      lastProgress = stableSince = time;
    } else if (advancing) {
      lastProgress = time;
      if (recovering) {
        recovering = false;
        recovered();
      }
      // A brief frame after each reload must not cause unlimited retries.
      if (time - stableSince >= 10000) attempts = 0;
    } else {
      stableSince = time;
      // Both players can resume deep into a video after waiting for each other.
      // Reopening the source too early cancels that range download.
      const timeout =
        attempts || (state.loadingSharedVideo && state.download !== "failed")
          ? RECOVERY_TIMEOUT
          : STALL_TIMEOUT;
      // A mobile player can keep downloading while its playhead is still.
      // Do not destroy that request on the first timeout. Only new bytes
      // earn more time, and a frozen decoder still has a hard deadline.
      const downloading =
        state.loadingSharedVideo &&
        state.download !== "failed" &&
        time - lastSharedGrowth < RECOVERY_TIMEOUT &&
        time - lastProgress < MAX_SHARED_BUFFERING;
      if (!downloading && time - lastProgress >= timeout) {
        lastProgress = time;
        if (attempts >= MAX_ATTEMPTS) {
          stopped = true;
          failed();
          return;
        }
        attempts++;
        recovering = true;
        recover("stall");
      }
    }
    lastPosition = state.position;
    timer = schedule(check, CHECK_INTERVAL);
  }
  timer = schedule(check, CHECK_INTERVAL);
  return {
    pause() {
      pausedQuietSince = now();
    },
    // Distinguish a real pause from a hidden tab or an offline interval.
    // Return true only when the new source will take care of calling play().
    resume() {
      if (stopped || pausedQuietSince === undefined) return false;
      const time = now();
      const quietTime = time - pausedQuietSince;
      pausedQuietSince = undefined;
      lastProgress = stableSince = lastBufferGrowth = time;
      const state = snapshot();
      if (
        !state.active ||
        !state.ready ||
        state.seeking ||
        state.download === "idle"
      )
        return false;
      if (
        state.download !== "failed" &&
        (quietTime < PAUSED_DOWNLOAD_TIMEOUT ||
          state.bufferedEnd === undefined ||
          !Number.isFinite(state.duration) ||
          state.bufferedEnd >= state.duration! - 0.5 ||
          (lastBufferEnd !== undefined &&
            state.bufferedEnd > lastBufferEnd + RESERVE_TOLERANCE))
      )
        return false;
      if (state.download === "hls") {
        tryRefill(time);
        return false;
      }
      // A same-position seek can reuse a hung native request. Reopen it
      // before playing, but leave intentionally suspended downloads alone.
      if (attempts >= MAX_ATTEMPTS) return false;
      attempts++;
      recovering = true;
      recover("resume");
      return true;
    },
    stop() {
      stopped = true;
      cancel(timer);
    },
  };
}
