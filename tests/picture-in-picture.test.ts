import assert from "node:assert/strict";
import { test } from "node:test";
import {
  enableAutomaticFloating,
  isFloating,
  supportsFloating,
  toggleFloating,
} from "../src/lib/picture-in-picture";

function fixture() {
  let action: (() => void) | null = null;
  const session = {
    setActionHandler(name: string, handler: (() => void) | null) {
      assert.equal(name, "enterpictureinpicture");
      action = handler;
    },
  };
  const doc = {
    pictureInPictureEnabled: true,
    pictureInPictureElement: null as HTMLVideoElement | null,
    defaultView: { navigator: { mediaSession: session } },
    async exitPictureInPicture() {
      doc.pictureInPictureElement = null;
    },
  };
  const video = {
    ownerDocument: doc,
    paused: false,
    ended: false,
    readyState: 4,
    autoPictureInPicture: false,
    async requestPictureInPicture() {
      doc.pictureInPictureElement = v;
    },
  };
  const v = video as unknown as HTMLVideoElement;
  return { doc, video, v, session, automatic: () => action?.() };
}

test("standard floating video opens and exits without starting playback", async () => {
  const { v, video } = fixture();
  video.paused = true;
  assert.ok(supportsFloating(v));
  await toggleFloating(v);
  assert.ok(isFloating(v));
  await toggleFloating(v);
  assert.ok(!isFloating(v));
  assert.ok(v.paused);
});

test("WebKit inline and floating presentation use the same video", async () => {
  const { v, video, doc } = fixture();
  doc.pictureInPictureEnabled = false;
  assert.ok(!supportsFloating(v));
  Object.assign(video, {
    webkitSupportsPresentationMode: (mode: string) =>
      mode === "picture-in-picture",
    webkitSetPresentationMode: (mode: string) =>
      Object.assign(video, { webkitPresentationMode: mode }),
  });
  assert.ok(supportsFloating(v));
  await toggleFloating(v);
  assert.ok(isFloating(v));
  await toggleFloating(v);
  assert.ok(!isFloating(v));
  video.readyState = 0;
  assert.ok(!supportsFloating(v));
});

test("automatic floating only enters on a browser request during playback and cleans up", async () => {
  const { v, video, automatic } = fixture();
  const cleanup = enableAutomaticFloating(v);
  assert.ok(video.autoPictureInPicture);
  video.paused = true;
  automatic();
  assert.ok(!isFloating(v));
  video.paused = false;
  automatic();
  assert.ok(isFloating(v));
  automatic();
  assert.ok(isFloating(v));
  await toggleFloating(v);
  cleanup();
  assert.ok(!video.autoPictureInPicture);
  automatic();
  assert.ok(!isFloating(v));
});

test("unsupported media actions and permission refusals preserve normal playback", async () => {
  const { v, session, video } = fixture();
  session.setActionHandler = () => {
    throw new Error("unknown action");
  };
  const cleanup = enableAutomaticFloating(v);
  video.requestPictureInPicture = async () => {
    throw new DOMException("blocked", "NotAllowedError");
  };
  await assert.rejects(toggleFloating(v), { name: "NotAllowedError" });
  assert.ok(!v.paused && !isFloating(v));
  cleanup();
});
