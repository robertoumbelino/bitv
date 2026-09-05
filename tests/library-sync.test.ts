import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIBRARY_REFRESH_INTERVAL as SIX_HOURS,
  LIBRARY_RETRY_INTERVAL,
  startLibrarySync,
} from "../src/lib/library-sync";

function harness({ stale = false, fail = false } = {}) {
  let time = 10 * SIX_HOURS;
  let calls = 0;
  let failure = fail;
  let id = 0;
  const timers = new Map<number, { at: number; callback: () => void }>();
  const state = {
    sourceId: "source-a",
    updatedAt: stale ? time - SIX_HOURS : time,
    busy: false,
    online: true,
  };
  const sync = startLibrarySync({
    snapshot: () => state,
    now: () => time,
    refresh: async () => {
      calls++;
      if (failure) throw new Error("Provider offline");
      state.updatedAt = time;
    },
    schedule: (callback, delay) => {
      timers.set(++id, { at: time + delay, callback });
      return id;
    },
    cancel: (timer) => {
      timers.delete(timer as number);
    },
  });
  return {
    sync,
    state,
    timers,
    calls: () => calls,
    recover: () => {
      failure = false;
    },
    async advance(duration: number) {
      await Promise.resolve();
      time += duration;
      for (const [key, timer] of [...timers]) {
        if (timer.at <= time) {
          timers.delete(key);
          timer.callback();
        }
      }
      await Promise.resolve();
      await Promise.resolve();
    },
  };
}

test("fresh cache opens immediately and refreshes every six hours while open", async () => {
  const h = harness();
  assert.equal(h.calls(), 0);
  await h.advance(SIX_HOURS - 60000);
  assert.equal(h.calls(), 0);
  await h.advance(60000);
  assert.equal(h.calls(), 1);
  await h.advance(SIX_HOURS);
  assert.equal(h.calls(), 2);
  h.sync.stop();
});

test("an expired library is refreshed on opening without waiting for the timer", async () => {
  const h = harness({ stale: true });
  assert.equal(h.calls(), 1);
  h.sync.stop();
  await h.advance(SIX_HOURS);
  assert.equal(h.calls(), 1);
  assert.equal(h.timers.size, 0);
});

test("failed refresh keeps the cache timestamp and retries after fifteen minutes", async () => {
  const h = harness({ stale: true, fail: true });
  const previous = h.state.updatedAt;
  await h.advance(LIBRARY_RETRY_INTERVAL - 60000);
  await h.sync.check();
  assert.equal(h.calls(), 1);
  assert.equal(h.state.updatedAt, previous);
  h.recover();
  await h.advance(60000);
  assert.equal(h.calls(), 2);
  assert.ok(h.state.updatedAt > previous);
  h.sync.stop();
});

test("offline or busy clients wait, then resume when checked again", async () => {
  const h = harness();
  h.state.online = false;
  await h.advance(SIX_HOURS);
  assert.equal(h.calls(), 0);
  h.state.online = true;
  h.state.busy = true;
  await h.sync.check();
  assert.equal(h.calls(), 0);
  h.state.busy = false;
  await h.sync.check();
  assert.equal(h.calls(), 1);
  h.sync.stop();
});

test("focus events cannot duplicate an in-flight refresh or restart a stopped scheduler", async () => {
  let calls = 0;
  let complete!: () => void;
  let scheduled = 0;
  const sync = startLibrarySync({
    snapshot: () => ({
      sourceId: "source",
      updatedAt: 0,
      online: true,
      busy: false,
    }),
    now: () => SIX_HOURS,
    refresh: () => {
      calls++;
      return new Promise<void>((resolve) => {
        complete = resolve;
      });
    },
    schedule: () => {
      scheduled++;
    },
    cancel: () => {},
  });
  await sync.check();
  await sync.check();
  assert.equal(calls, 1);
  sync.stop();
  complete();
  await Promise.resolve();
  await sync.check();
  assert.equal(calls, 1);
  assert.equal(scheduled, 0);
});
