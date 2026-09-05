export const LIBRARY_REFRESH_INTERVAL = 6 * 60 * 60 * 1000;
export const LIBRARY_RETRY_INTERVAL = 15 * 60 * 1000;

interface SyncSnapshot {
  sourceId?: string;
  updatedAt?: number;
  busy: boolean;
  online: boolean;
}

// The clock and timer are injectable so six-hour scheduling can be tested instantly.
export function startLibrarySync({
  snapshot,
  refresh,
  now = Date.now,
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}: {
  snapshot: () => SyncSnapshot;
  refresh: () => Promise<void>;
  now?: () => number;
  schedule?: (callback: () => void, delay: number) => unknown;
  cancel?: (timer: unknown) => void;
}) {
  let stopped = false;
  let running = false;
  let timer: unknown;
  let retryAt = 0;
  let sourceId: string | undefined;

  async function check() {
    if (stopped || running) return;
    cancel(timer);
    const state = snapshot();
    if (state.sourceId !== sourceId) {
      sourceId = state.sourceId;
      retryAt = 0;
    }
    if (
      state.sourceId &&
      state.updatedAt !== undefined &&
      !state.busy &&
      state.online &&
      now() >= state.updatedAt + LIBRARY_REFRESH_INTERVAL &&
      now() >= retryAt
    ) {
      running = true;
      try {
        await refresh();
        retryAt = 0;
      } catch {
        retryAt = now() + LIBRARY_RETRY_INTERVAL;
      } finally {
        running = false;
      }
    }
    if (!stopped)
      timer = schedule(() => {
        void check();
      }, 60000);
  }
  void check();
  return {
    check,
    stop() {
      stopped = true;
      cancel(timer);
    },
  };
}
