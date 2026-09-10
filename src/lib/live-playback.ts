export const LIVE_START_BUFFER = 8;
export const LIVE_START_TIMEOUT = 10000;
const RECOVERY_TIMEOUT = 15000;
const STALL_TIMEOUT = 3000;
const MAX_ATTEMPTS = 2;

interface LiveSnapshot {
  active: boolean;
  paused: boolean;
  seeking: boolean;
  ready: boolean;
  position: number;
  bufferedEnd: number;
  segmentDuration: number;
  connection: number;
}

// Live has a sliding timeline. Keep useful media during a refill, but reconnect
// at the provider's current window when that is no longer enough to resume.
export function startLivePlayback({
  snapshot,
  play,
  buffering,
  refill,
  reconnect,
  recovered,
  failed,
  now = Date.now,
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}: {
  snapshot: () => LiveSnapshot;
  play: () => void;
  buffering: (recovering: boolean) => void;
  refill: () => void;
  reconnect: () => void;
  recovered: () => void;
  failed: () => void;
  now?: () => number;
  schedule?: (callback: () => void, delay: number) => unknown;
  cancel?: (timer: unknown) => void;
}) {
  let timer: unknown;
  let stopped = false;
  let phase: "buffering" | "starting" | "playing" = "buffering";
  let previous = snapshot();
  let lastCheck = now();
  let deadline = lastCheck + LIVE_START_TIMEOUT;
  let lastProgress = lastCheck;
  let lastGrowth = lastCheck;
  let stableSince = lastCheck;
  let lastRefill = -Infinity;
  let lastAttempt = -Infinity;
  let attempts = 0;
  let refills = 0;
  let expectedConnection = previous.connection;
  let pendingError: "network" | "media" | undefined;

  function refillBuffer(time: number) {
    if (refills >= 2 || time - lastRefill < 30000) return;
    lastRefill = time;
    refills++;
    try {
      refill();
    } catch {
      // The stall monitor will escalate if loading cannot be restarted.
    }
  }

  function recover(state: LiveSnapshot, time: number, reload: boolean) {
    if (attempts >= MAX_ATTEMPTS) {
      stopped = true;
      failed();
      return;
    }
    // Only the first stall gets a soft restart. Subsequent failures reconnect.
    const hard = reload || attempts > 0;
    attempts++;
    pendingError = undefined;
    lastAttempt = lastProgress = stableSince = lastGrowth = time;
    deadline = time + RECOVERY_TIMEOUT;
    phase = "buffering";
    buffering(true);
    if (hard) {
      expectedConnection = state.connection + 1;
      reconnect();
    } else {
      // This attempt is separate from preventive refills and must still run
      // when their cooldown/budget has been used up.
      lastRefill = time;
      try {
        refill();
      } catch {
        // Leave the bounded recovery deadline in place.
      }
    }
  }

  function check() {
    if (stopped) return;
    const state = snapshot();
    const time = now();
    const elapsed = time - lastCheck;
    lastCheck = time;
    const sameConnection = state.connection === previous.connection;
    const ahead = Math.max(0, state.bufferedEnd - state.position);
    const advancing =
      sameConnection &&
      state.ready &&
      !state.paused &&
      !state.seeking &&
      state.position > previous.position + 0.05 &&
      state.position - previous.position <= elapsed / 500 + 0.5;
    if (!state.active) {
      deadline += elapsed;
      lastProgress = lastGrowth = stableSince = time;
    } else {
      if (!sameConnection || state.bufferedEnd > previous.bufferedEnd + 0.05) {
        lastGrowth = time;
        refills = 0;
      }
      if (pendingError === "media" && time - lastAttempt >= 5000) {
        recover(state, time, true);
      } else if (phase === "buffering") {
        if (
          state.connection >= expectedConnection &&
          state.ready &&
          !state.seeking &&
          (ahead >= LIVE_START_BUFFER || (time >= deadline && ahead >= 1))
        ) {
          phase = "starting";
          lastProgress = stableSince = time;
          play();
        } else if (time >= deadline) {
          recover(state, time, true);
        }
      } else {
        if (advancing) {
          lastProgress = time;
          if (phase === "starting") {
            phase = "playing";
            recovered();
          }
          // A single frame or timeline jump must not reset the retry budget.
          if (time - stableSince >= 20000) attempts = 0;
        } else {
          stableSince = time;
        }
        const segment = Math.max(1, state.segmentDuration || 6);
        if (
          phase === "playing" &&
          ahead > 1 &&
          (pendingError === "network" ||
            (advancing &&
              ahead <= Math.max(LIVE_START_BUFFER, segment * 1.5) &&
              time - lastGrowth >= Math.max(5000, segment * 1500)))
        ) {
          pendingError = undefined;
          refillBuffer(time);
        }
        if (time - lastProgress >= STALL_TIMEOUT) {
          recover(state, time, false);
        }
      }
    }
    previous = state;
    if (!stopped) timer = schedule(check, 250);
  }
  timer = schedule(check, 250);
  return {
    interrupt(error: "network" | "media") {
      if (!stopped) pendingError = error;
    },
    resume() {
      if (stopped) return;
      phase = "buffering";
      deadline = now() + LIVE_START_TIMEOUT;
      lastProgress = stableSince = lastGrowth = now();
      buffering(false);
    },
    stop() {
      stopped = true;
      cancel(timer);
    },
  };
}
