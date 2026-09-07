export const STALL_TIMEOUT = 3000;
export const RECOVERY_TIMEOUT = 15000;
const MAX_ATTEMPTS = 2;

interface PlaybackSnapshot {
  position: number;
  ready: boolean;
  seeking: boolean;
  active: boolean;
  bufferedEnd?: number;
  duration?: number;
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
  let lastBufferGrowth = now();
  let lastRefill = -Infinity;
  let refillAttempts = 0;
  function check() {
    if (stopped) return;
    const state = snapshot();
    const time = now();
    const bufferEnd = state.bufferedEnd;
    const bufferChanged = bufferEnd !== lastBufferEnd;
    if (bufferChanged || !state.active || state.seeking || !state.ready) {
      lastBufferGrowth = time;
      if (
        bufferEnd !== undefined &&
        lastBufferEnd !== undefined &&
        bufferEnd > lastBufferEnd + 0.5
      )
        refillAttempts = 0;
    }
    const advancing =
      state.ready && !state.seeking && state.position > lastPosition + 0.05;
    if (
      refill &&
      state.active &&
      advancing &&
      !recovering &&
      bufferEnd !== undefined &&
      Number.isFinite(state.duration) &&
      bufferEnd < state.duration! - 0.5 &&
      bufferEnd - state.position > 2 &&
      bufferEnd - state.position <= 15 &&
      time - lastBufferGrowth >= 5000 &&
      time - lastRefill >= 30000 &&
      refillAttempts < 2
    ) {
      lastRefill = time;
      refillAttempts++;
      // A failed preventive attempt must not disable the normal stall recovery.
      try {
        refill();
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
    timer = schedule(check, 1000);
  }
  timer = schedule(check, 1000);
  return {
    stop() {
      stopped = true;
      cancel(timer);
    },
  };
}
