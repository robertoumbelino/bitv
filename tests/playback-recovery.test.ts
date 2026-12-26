import { test } from "node:test";
import assert from "node:assert/strict";
import {
  startPlaybackRecovery,
  STALL_TIMEOUT,
  RECOVERY_TIMEOUT,
} from "../src/lib/playback-recovery";

function harness({
  initialReserve = 30,
  segmentDuration = 6,
}: {
  initialReserve?: number;
  segmentDuration?: number;
} = {}) {
  let time = 0;
  let timer: (() => void) | undefined;
  let attempts = 0,
    recoveries = 0,
    failures = 0;
  let refills = 0;
  const state = {
    loadingSharedVideo: false,
    position: 327.625,
    active: true,
    ready: true,
    seeking: false,
    bufferedEnd: 327.625 + initialReserve,
    duration: 1000,
    segmentDuration,
    download: "loading" as "loading" | "idle" | "failed" | "hls",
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
    refill: () => {
      refills++;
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
    refills: () => refills,
    advance(milliseconds: number, playing = false, bufferedGrowth = 0) {
      for (let elapsed = 0; elapsed < milliseconds; elapsed += 1000) {
        time += 1000;
        if (playing) {
          state.position += 1;
          state.bufferedEnd += bufferedGrowth;
        }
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

test("a slow initial shared seek can finish without restarting its download", () => {
  const h = harness();
  h.state.loadingSharedVideo = true;
  h.state.seeking = true;
  h.advance(7000);
  assert.equal(h.counts().attempts, 0);
  h.state.loadingSharedVideo = false;
  h.state.seeking = false;
  h.advance(1000, true);
  assert.equal(h.counts().attempts, 0);
  h.advance(STALL_TIMEOUT);
  assert.equal(h.counts().attempts, 1);
  h.controller.stop();
});

test("stagnant buffer triggers a silent refill before playback stalls", () => {
  const h = harness();
  h.advance(14000, true);
  assert.equal(h.refills(), 0);
  h.advance(1000, true);
  assert.equal(h.refills(), 1);
  assert.deepEqual(h.counts(), { attempts: 0, recoveries: 0, failures: 0 });
  h.advance(10000, true);
  assert.equal(h.refills(), 1);
  // If the refill cannot restore data, retain the foreground recovery.
  h.advance(STALL_TIMEOUT);
  assert.equal(h.counts().attempts, 1);
  h.controller.stop();
});

test("a sustained shrinking reserve refills silently, but a single dip does not", () => {
  const isolated = harness({ initialReserve: 15 });
  isolated.advance(2000, true, 1);
  isolated.advance(1000, true);
  isolated.advance(10000, true, 1);
  assert.equal(isolated.refills(), 0);
  isolated.controller.stop();

  const sustained = harness({ initialReserve: 15 });
  sustained.advance(13000, true, 0.25);
  assert.equal(sustained.refills(), 1);
  assert.deepEqual(sustained.counts(), {
    attempts: 0,
    recoveries: 0,
    failures: 0,
  });
  sustained.controller.stop();
});

test("normal segment cadences do not trigger a refill", () => {
  for (const segmentDuration of [4, 6, 10, 12]) {
    const h = harness({ initialReserve: 15, segmentDuration });
    for (let second = 0; second < segmentDuration * 10; second++) {
      h.advance(
        1000,
        true,
        second % segmentDuration === segmentDuration - 1 ? segmentDuration : 0,
      );
    }
    assert.equal(h.refills(), 0);
    h.controller.stop();
  }
});

test("a dead download with a short initial reserve refills before stalling", () => {
  const h = harness({ initialReserve: 8 });
  h.advance(6000, true);
  assert.equal(h.refills(), 0);
  h.advance(1000, true);
  assert.equal(h.refills(), 1);
  assert.deepEqual(h.counts(), { attempts: 0, recoveries: 0, failures: 0 });
  h.controller.stop();
});

test("a dead download with long segments still refills before stalling", () => {
  const h = harness({ initialReserve: 15, segmentDuration: 12 });
  h.advance(12000, true);
  assert.equal(h.refills(), 0);
  h.advance(1000, true);
  assert.equal(h.refills(), 1);
  assert.deepEqual(h.counts(), { attempts: 0, recoveries: 0, failures: 0 });
  h.controller.stop();
});

test("fractional and minimal reserves recover before crossing the polling boundary", () => {
  for (const initialReserve of [14.5, 3, 2.4]) {
    const h = harness({ initialReserve, segmentDuration: 12 });
    if (initialReserve <= 3) {
      h.advance(1000, true);
      assert.equal(h.refills(), 0);
      h.advance(1000, true);
    } else {
      h.advance(13000, true);
    }
    assert.equal(h.refills(), 1);
    assert.deepEqual(h.counts(), {
      attempts: 0,
      recoveries: 0,
      failures: 0,
    });
    h.controller.stop();
  }
});

test("a healthy one-segment reserve is not restarted before its next segment", () => {
  const h = harness({ initialReserve: 10, segmentDuration: 10 });
  for (let second = 0; second < 60; second++) {
    h.advance(1000, true, second % 10 === 9 ? 10 : 0);
  }
  assert.equal(h.refills(), 0);
  h.controller.stop();
});

test("chunked downloads cannot hide a falling reserve or reset the refill budget", () => {
  const h = harness({ initialReserve: 15 });

  const consumeWithChunkedDelivery = () => {
    for (let second = 0; second < 36; second++) {
      h.advance(1000, true, second % 4 === 3 ? 3 : 0);
    }
  };

  consumeWithChunkedDelivery();
  assert.equal(h.refills(), 1);

  // A small segment restores some data, but not a healthy reserve.
  h.state.bufferedEnd = h.state.position + 14;
  consumeWithChunkedDelivery();
  assert.equal(h.refills(), 2);

  h.state.bufferedEnd = h.state.position + 14;
  consumeWithChunkedDelivery();
  assert.equal(h.refills(), 2);
  h.controller.stop();
});

test("stable low-buffer throughput replenishes the preventive refill budget", () => {
  const h = harness({ initialReserve: 15 });

  const consumeTooSlowly = () => {
    for (let second = 0; second < 36; second++) {
      h.advance(1000, true, second % 4 === 3 ? 3 : 0);
    }
  };
  consumeTooSlowly();
  h.state.bufferedEnd = h.state.position + 14;
  consumeTooSlowly();
  assert.equal(h.refills(), 2);

  h.state.bufferedEnd = h.state.position + 12;
  for (let second = 0; second < 40; second++) {
    h.advance(1000, true, second % 4 === 3 ? 4 : 0);
  }
  h.state.bufferedEnd = h.state.position + 8;
  h.advance(7000, true);
  assert.equal(h.refills(), 3);
  h.controller.stop();
});

test("healthy buffering, fully downloaded media and intentional pauses do not restart requests", () => {
  const h = harness();
  for (let index = 0; index < 30; index++) {
    h.state.bufferedEnd = h.state.position + 10;
    h.advance(1000, true);
  }
  assert.equal(h.refills(), 0);
  h.state.duration = h.state.bufferedEnd;
  h.advance(6000, true);
  assert.equal(h.refills(), 0);
  h.state.duration = 1000;
  h.state.active = false;
  h.advance(60000);
  assert.equal(h.refills(), 0);
  h.controller.stop();
});

test("a long pause with a stuck native request reopens once at the paused position before playback", () => {
  const h = harness({ initialReserve: 9 });
  h.state.active = false;
  h.controller.pause();
  h.advance(120000);
  assert.equal(h.counts().attempts, 0);
  h.state.active = true;
  assert.equal(h.controller.resume(), true);
  assert.equal(h.controller.resume(), false);
  assert.equal(h.counts().attempts, 1);
  assert.equal(h.state.position, 327.625);
  assert.equal(h.refills(), 0);
  h.state.ready = false;
  h.advance(5000);
  assert.equal(h.counts().attempts, 1);
  h.state.ready = true;
  h.advance(12000, true, 1);
  assert.deepEqual(h.counts(), { attempts: 1, recoveries: 1, failures: 0 });
  h.controller.stop();
});

test("short pauses, recent downloads, idle connections and complete videos keep their buffers", () => {
  for (const scenario of [
    "short",
    "growing",
    "idle",
    "complete",
    "offline",
    "seeking",
  ]) {
    const h = harness();
    h.state.active = false;
    h.controller.pause();
    h.advance(scenario === "short" ? 5000 : 120000);
    if (scenario === "growing") {
      h.state.bufferedEnd += 5;
      h.advance(2000);
    }
    if (scenario === "idle") h.state.download = "idle";
    if (scenario === "complete") h.state.duration = h.state.bufferedEnd;
    if (scenario === "seeking") h.state.seeking = true;
    h.state.active = scenario !== "offline";
    assert.equal(h.controller.resume(), false, scenario);
    assert.equal(h.counts().attempts, 0, scenario);
    assert.equal(h.refills(), 0, scenario);
    h.controller.stop();
  }
});

test("a media error during pause waits for play and then reopens even after a short pause", () => {
  const h = harness();
  h.state.active = false;
  h.controller.pause();
  h.state.download = "failed";
  h.state.duration = NaN;
  h.advance(5000);
  assert.equal(h.counts().attempts, 0);
  h.state.active = true;
  assert.equal(h.controller.resume(), true);
  assert.equal(h.counts().attempts, 1);
  h.controller.stop();
});

test("HLS can restart segment requests on resume without dropping buffered video", () => {
  const h = harness({ initialReserve: 9 });
  h.state.download = "hls";
  h.state.active = false;
  h.controller.pause();
  h.advance(120000);
  h.state.active = true;
  assert.equal(h.controller.resume(), false);
  assert.equal(h.refills(), 1);
  h.advance(8000, true);
  assert.equal(h.refills(), 1);
  assert.equal(h.counts().attempts, 0);
  h.controller.stop();
});

test("returning from inactivity alone gives downloads a grace period and limits preventive attempts", () => {
  const h = harness();
  h.state.active = false;
  h.advance(120000);
  h.state.active = true;
  h.state.bufferedEnd = h.state.position + 12;
  h.advance(4000, true);
  assert.equal(h.refills(), 0);
  h.advance(5000, true);
  assert.equal(h.refills(), 1);
  h.state.active = false;
  h.advance(60000);
  h.state.active = true;
  h.state.position -= 10;
  h.advance(9000, true);
  assert.equal(h.refills(), 2);
  h.state.active = false;
  h.advance(60000);
  h.state.active = true;
  h.state.position -= 10;
  h.advance(10000, true);
  assert.equal(h.refills(), 2);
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

test("a shared player keeps a growing download past 15s, but still recovers if it stops", () => {
  const h = harness();
  h.state.loadingSharedVideo = true;
  for (let i = 0; i < 20; i++) {
    h.state.bufferedEnd += 0.3;
    h.advance(1000);
  }
  assert.equal(h.counts().attempts, 0);
  h.advance(RECOVERY_TIMEOUT);
  assert.equal(h.counts().attempts, 1);
  h.controller.stop();
});

test("a growing shared download cannot suppress recovery forever or hide a media error", () => {
  for (const failed of [false, true]) {
    const h = harness();
    h.state.loadingSharedVideo = true;
    for (let i = 0; i < 60; i++) {
      if (failed && i === 5) h.state.download = "failed";
      h.state.bufferedEnd += 0.3;
      h.advance(1000);
      if (h.counts().attempts) break;
    }
    assert.equal(h.counts().attempts, 1);
    h.controller.stop();
  }
});
