import { test } from "node:test";
import assert from "node:assert/strict";
import {
  startPlaybackRecovery,
  STALL_TIMEOUT,
  RECOVERY_TIMEOUT,
} from "../src/lib/playback-recovery";

function harness() {
  let time = 0;
  let timer: (() => void) | undefined;
  let attempts = 0,
    recoveries = 0,
    failures = 0;
  const state = {
    position: 327.625,
    active: true,
    ready: true,
    seeking: false,
  };
  const controller = startPlaybackRecovery({
    snapshot: () => state,
    recover: () => {
      attempts++;
    },
    recovered: () => {
      recoveries++;
    },
    failed: () => {
      failures++;
    },
    now: () => time,
    schedule: (callback) => {
      timer = callback;
    },
    cancel: () => {
      timer = undefined;
    },
  });
  return {
    state,
    controller,
    counts: () => ({ attempts, recoveries, failures }),
    advance(milliseconds: number, playing = false) {
      for (let elapsed = 0; elapsed < milliseconds; elapsed += 1000) {
        time += 1000;
        if (playing) state.position += 1;
        const callback = timer;
        timer = undefined;
        callback?.();
      }
    },
  };
}

test("brief buffering recovers naturally; prolonged stalls trigger recovery without moving the position", () => {
  const h = harness();
  h.advance(STALL_TIMEOUT - 1000);
  assert.equal(h.counts().attempts, 0);
  h.advance(1000, true);
  h.advance(STALL_TIMEOUT);
  assert.equal(h.counts().attempts, 1);
  assert.equal(h.state.position, 328.625);
  h.advance(1000, true);
  assert.equal(h.counts().recoveries, 1);
  h.controller.stop();
});

test("failed reloads stop after two attempts even when metadata never arrives", () => {
  const h = harness();
  h.advance(STALL_TIMEOUT);
  h.state.ready = false;
  h.advance(RECOVERY_TIMEOUT);
  assert.equal(h.counts().attempts, 2);
  h.advance(RECOVERY_TIMEOUT * 3);
  assert.deepEqual(h.counts(), { attempts: 2, recoveries: 0, failures: 1 });
  assert.equal(h.state.position, 327.625);
});

test("paused, offline or hidden playback and unmounted players never auto-restart", () => {
  const h = harness();
  h.advance(STALL_TIMEOUT);
  h.state.active = false;
  h.advance(60000);
  assert.equal(h.counts().attempts, 1);
  h.state.active = true;
  h.advance(RECOVERY_TIMEOUT - 1000);
  assert.equal(h.counts().attempts, 1);
  h.controller.stop();
  h.advance(60000);
  assert.equal(h.counts().attempts, 1);
});

test("seeking and restoring metadata do not count as recovered playback", () => {
  const h = harness();
  h.advance(STALL_TIMEOUT);
  h.state.seeking = true;
  h.state.position = 400;
  h.advance(1000);
  h.state.seeking = false;
  h.advance(1000);
  assert.equal(h.counts().recoveries, 0);
  h.advance(1000, true);
  assert.equal(h.counts().recoveries, 1);
});

test("brief playback cannot reset the retry budget, but sustained playback can", () => {
  const h = harness();
  h.advance(STALL_TIMEOUT);
  h.advance(1000, true);
  h.advance(RECOVERY_TIMEOUT);
  h.advance(1000, true);
  h.advance(RECOVERY_TIMEOUT);
  assert.equal(h.counts().failures, 1);

  const healthy = harness();
  healthy.advance(STALL_TIMEOUT);
  healthy.advance(12000, true);
  healthy.advance(STALL_TIMEOUT);
  assert.equal(healthy.counts().attempts, 2);
  healthy.advance(RECOVERY_TIMEOUT);
  assert.equal(healthy.counts().attempts, 3);
  assert.equal(healthy.counts().failures, 0);
  healthy.controller.stop();
});
