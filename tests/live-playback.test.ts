import { test } from "node:test";
import assert from "node:assert/strict";
import { startLivePlayback } from "../src/lib/live-playback";

function harness() {
  let time = 0;
  let timer: (() => void) | undefined;
  const events: string[] = [];
  const state = {
    active: true,
    paused: true,
    seeking: false,
    ready: false,
    position: 100,
    bufferedEnd: 100,
    segmentDuration: 6,
    connection: 1,
  };
  const controller = startLivePlayback({
    snapshot: () => ({ ...state }),
    play: () => {
      events.push("play");
      state.paused = false;
    },
    buffering: (recovery) => {
      events.push(recovery ? "recover" : "prepare");
      state.paused = true;
    },
    refill: () => {
      events.push("refill");
    },
    reconnect: () => {
      events.push("reconnect");
      state.connection++;
      state.position = state.bufferedEnd = 0;
      state.ready = false;
    },
    recovered: () => {
      events.push("playing");
    },
    failed: () => {
      events.push("failed");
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
    controller,
    state,
    events,
    count: (event: string) => events.filter((value) => value === event).length,
    buffer(seconds: number) {
      state.ready = true;
      state.bufferedEnd = state.position + seconds;
    },
    advance(milliseconds: number, progress = true) {
      for (let elapsed = 0; elapsed < milliseconds; elapsed += 250) {
        time += 250;
        if (progress && !state.paused && state.ready && !state.seeking)
          state.position += Math.max(
            0,
            Math.min(0.25, state.bufferedEnd - state.position),
          );
        const callback = timer;
        timer = undefined;
        callback?.();
      }
    },
  };
}

test("starts as soon as eight playable seconds accumulate, not eight wall-clock seconds", () => {
  const h = harness();
  h.buffer(4);
  h.advance(2000);
  assert.equal(h.count("play"), 0);
  h.buffer(8);
  h.advance(250);
  assert.equal(h.count("play"), 1);
  assert.equal(h.state.position, 100);
  assert.equal(h.count("playing"), 0);
  h.advance(250);
  assert.equal(h.count("playing"), 1);
});

test("short windows start with available playable media after ten seconds", () => {
  const h = harness();
  h.buffer(3);
  h.advance(9750);
  assert.equal(h.count("play"), 0);
  h.advance(250);
  assert.equal(h.count("play"), 1);
  assert.equal(h.count("reconnect"), 0);
});

test("empty streams reconnect twice with a grace period and then offer manual retry", () => {
  const h = harness();
  h.advance(10000);
  assert.equal(h.count("reconnect"), 1);
  h.advance(14750);
  assert.equal(h.count("reconnect"), 1);
  h.advance(250);
  assert.equal(h.count("reconnect"), 2);
  h.advance(60000);
  assert.equal(h.count("failed"), 1);
  assert.equal(h.count("reconnect"), 2);
});

test("normal six-second segment cadence does not trigger preventive refills", () => {
  const h = harness();
  h.buffer(12);
  h.advance(500);
  for (let i = 0; i < 10; i++) {
    h.advance(6000);
    h.buffer(12);
  }
  assert.equal(h.count("refill"), 0);
  assert.equal(h.count("recover"), 0);
});

test("stagnant downloads are restarted silently before the reserve runs out", () => {
  const h = harness();
  h.buffer(18);
  h.advance(500);
  h.advance(9250);
  assert.equal(h.count("refill"), 1);
  assert.equal(h.count("recover"), 0);
  assert.equal(h.state.paused, false);
  assert.ok(h.state.bufferedEnd - h.state.position > 8);
  h.advance(4000);
  assert.equal(h.count("refill"), 1);
});

test("longer segments get a correspondingly longer silence tolerance", () => {
  const h = harness();
  h.state.segmentDuration = 12;
  h.buffer(30);
  h.advance(500);
  h.advance(15000);
  assert.equal(h.count("refill"), 0);
  h.advance(3250);
  assert.equal(h.count("refill"), 1);
});

test("a lasting stall pauses to rebuild the reserve without losing the timeline", () => {
  const h = harness();
  h.buffer(10);
  h.advance(500);
  h.state.ready = false;
  const position = h.state.position;
  h.advance(3000);
  assert.equal(h.count("recover"), 1);
  assert.equal(h.count("refill"), 1);
  assert.equal(h.count("reconnect"), 0);
  assert.equal(h.state.position, position);
  h.buffer(4);
  h.advance(2000);
  assert.equal(h.state.paused, true);
  h.buffer(8);
  h.advance(250);
  assert.equal(h.count("play"), 2);
  assert.equal(h.count("playing"), 1);
  h.advance(250);
  assert.equal(h.count("playing"), 2);
});

test("failed soft recovery reconnects into a new sliding timeline", () => {
  const h = harness();
  h.buffer(10);
  h.advance(500);
  h.state.ready = false;
  h.advance(3000);
  h.advance(15000);
  assert.equal(h.count("reconnect"), 1);
  h.state.position = 12;
  h.buffer(8);
  h.advance(250);
  assert.equal(h.count("playing"), 1);
  h.advance(250);
  assert.equal(h.count("playing"), 2);
  assert.ok(h.state.position < 100);
});

test("a fatal network error with playable reserve does not interrupt the picture", () => {
  const h = harness();
  h.buffer(60);
  h.advance(500);
  h.controller.interrupt("network");
  h.advance(250);
  assert.equal(h.count("refill"), 1);
  assert.equal(h.count("recover"), 0);
  assert.equal(h.state.paused, false);
  for (let i = 0; i < 10; i++) {
    h.controller.interrupt("network");
    h.advance(250);
  }
  assert.equal(h.count("refill"), 1);
});

test("decoder errors reconnect and repeated errors cannot exhaust retries in a tight loop", () => {
  const h = harness();
  h.buffer(12);
  h.advance(500);
  h.controller.interrupt("media");
  h.advance(250);
  assert.equal(h.count("reconnect"), 1);
  h.controller.interrupt("media");
  h.advance(4750);
  assert.equal(h.count("reconnect"), 1);
  h.advance(250);
  assert.equal(h.count("reconnect"), 2);
});

test("pause/offline/background suspends deadlines and never starts playback", () => {
  const h = harness();
  h.advance(5000);
  h.state.active = false;
  h.buffer(12);
  h.advance(60000);
  assert.equal(h.count("play"), 0);
  assert.equal(h.count("reconnect"), 0);
  h.state.active = true;
  h.controller.resume();
  h.advance(250);
  assert.equal(h.count("play"), 1);
  h.controller.stop();
  h.controller.interrupt("media");
  h.advance(60000);
  assert.equal(h.count("reconnect"), 0);
});

test("brief frames and seeks cannot reset the finite recovery budget", () => {
  const h = harness();
  h.buffer(30);
  h.advance(500);
  h.advance(3000, false);
  h.buffer(8);
  h.advance(500);
  h.advance(3000, false);
  assert.equal(h.count("reconnect"), 1);
  h.state.position = 500;
  h.buffer(8);
  h.state.seeking = true;
  h.advance(500);
  assert.equal(h.count("playing"), 2);
  h.state.seeking = false;
  h.advance(500);
  h.advance(3000, false);
  assert.equal(h.count("failed"), 1);
});

test("sustained playback replenishes the recovery budget", () => {
  const h = harness();
  h.buffer(12);
  h.advance(500);
  h.advance(3000, false);
  h.buffer(40);
  h.advance(22000);
  h.advance(3000, false);
  assert.equal(h.count("recover"), 2);
  assert.equal(h.count("reconnect"), 0);
  assert.equal(h.count("failed"), 0);
});
