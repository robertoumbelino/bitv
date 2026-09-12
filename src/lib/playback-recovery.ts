export const STALL_TIMEOUT = 3000;
export const RECOVERY_TIMEOUT = 15000;
const MAX_ATTEMPTS = 2;
const LOW_BUFFER_RESERVE = 15;
const HEALTHY_BUFFER_RESERVE = LOW_BUFFER_RESERVE + 1;
const LOWEST_PLAYABLE_RESERVE = 0;
const RESERVE_TOLERANCE = 0.05;
const DEFAULT_SEGMENT_DURATION = 6;
const MIN_THROUGHPUT_WINDOW = 5000;
const SEGMENT_GRACE = 1000;
const CHECK_INTERVAL = 1000;

interface PlaybackSnapshot {
  position: number;
  ready: boolean;
  seeking: boolean;
  active: boolean;
  bufferedEnd?: number;
  duration?: number;
  segmentDuration?: number;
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
  recover: () => void;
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
  let lastRefill = -Infinity;
  let refillAttempts = 0;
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
    if (
      (reserveAtRisk || growthOverdue || sustainedLoss) &&
      time - lastRefill >= 30000 &&
      refillAttempts < 2
    ) {
      lastRefill = time;
      refillAttempts++;
      growthWindowStartedAt = undefined;
      growthWindowReserve = undefined;
      decliningSamples = 0;
      // A failed preventive attempt must not disable the normal stall recovery.
      try {
        refill?.();
      } catch {
        /* Let the stall watchdog handle persistent failures. */
      }
    }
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
      if (
        time - lastProgress >=
        (attempts ? RECOVERY_TIMEOUT : STALL_TIMEOUT)
      ) {
        lastProgress = time;
        if (attempts >= MAX_ATTEMPTS) {
          stopped = true;
          failed();
          return;
        }
        attempts++;
        recovering = true;
        recover();
      }
    }
    lastPosition = state.position;
    timer = schedule(check, CHECK_INTERVAL);
  }
  timer = schedule(check, CHECK_INTERVAL);
  return {
    stop() {
      stopped = true;
      cancel(timer);
    },
  };
}
