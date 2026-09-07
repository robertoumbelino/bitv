import { test } from "node:test";
import assert from "node:assert/strict";
import { bufferedEndAt, restartBuffering } from "../src/lib/playback-buffer";

test("buffer monitoring ignores future data separated from the playhead by a gap", () => {
  const ranges = {
    length: 2,
    start: (index: number) => [0, 50][index],
    end: (index: number) => [30, 100][index],
  };
  assert.equal(bufferedEndAt(ranges, 20), 30);
  assert.equal(bufferedEndAt(ranges, 35), 35);
  assert.equal(bufferedEndAt(ranges, 60), 100);
});

test("HLS restarts requests without seeking, replacing the source or clearing the buffer", () => {
  const calls: unknown[] = [];
  const video: Pick<HTMLVideoElement, "currentTime" | "preload"> = {
    get currentTime() {
      return 327.625;
    },
    set currentTime(_value: number) {
      throw new Error("HLS must not seek");
    },
    preload: "metadata",
  };
  restartBuffering(video, {
    stopLoad() {
      calls.push("stopLoad");
    },
    startLoad(position, skipSeek) {
      calls.push([position, skipSeek]);
    },
  });
  assert.deepEqual(calls, ["stopLoad", [327.625, true]]);
});

test("native refill requests the identical timestamp without calling load or play", () => {
  const seeks: number[] = [];
  const video: Pick<HTMLVideoElement, "currentTime" | "preload"> = {
    get currentTime() {
      return 327.625;
    },
    set currentTime(value: number) {
      seeks.push(value);
    },
    preload: "metadata",
  };
  restartBuffering(video, null);
  assert.deepEqual(seeks, [327.625]);
  assert.equal(video.preload, "auto");
});
