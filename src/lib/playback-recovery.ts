export const STALL_TIMEOUT = 3000;
export const RECOVERY_TIMEOUT = 15000;
const MAX_ATTEMPTS = 2;

interface PlaybackSnapshot {
  position: number;
  ready: boolean;
  seeking: boolean;
  active: boolean;
}

// Observe actual playback progress; a `playing` event alone does not prove recovery.
export function startPlaybackRecovery({
  snapshot,
  recover,
  recovered,
  failed,
  now = Date.now,
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}: {
  snapshot: () => PlaybackSnapshot;
  recover: () => void;
  recovered: () => void;
  failed: () => void;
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
  function check() {
    if (stopped) return;
    const state = snapshot();
    const time = now();
    if (!state.active) {
      lastProgress = stableSince = time;
    } else if (
      state.ready &&
      !state.seeking &&
      state.position > lastPosition + 0.05
    ) {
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
