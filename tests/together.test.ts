import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCode } from "../src/lib/together-peer";
import { startSync, type SharedItem } from "../src/lib/together-sync";
import { shareUrl } from "../src/lib/share";

class TestVideo extends EventTarget {
  currentTime = 0;
  paused = true;
  duration = 90;
  playbackRate = 1;
  readyState = 4;
  seeking = false;
  ended = false;
  pause() {
    this.paused = true;
  }
  async play() {
    this.paused = false;
  }
  element() {
    return this as unknown as HTMLVideoElement;
  }
}

function link() {
  const events: Array<() => void> = [];
  function channel() {
    return {
      readyState: "open",
      onmessage: null,
      send(data: string) {
        const other = this === a ? b : a;
        events.push(() =>
          other.onmessage?.call(other, { data } as MessageEvent),
        );
      },
    } as unknown as RTCDataChannel;
  }
  const a = channel(),
    b = channel();
  return {
    a,
    b,
    flush() {
      let count = 0;
      while (events.length) {
        assert.ok(++count < 30, "commands must not echo between players");
        events.shift()!();
      }
    },
  };
}
const mediaHash = new URL(
  shareUrl("https://bitv.example", {
    id: "movie:7",
    title: "Teste",
    kind: "movie",
    category: "Teste",
    adult: false,
    streamUrl: "https://provider.example/test.mp4",
  }),
).hash;

test("two players share play, pause, seeks, buffering and drift correction without echo", () => {
  const { a, b, flush } = link();
  const hostVideo = new TestVideo(),
    guestVideo = new TestVideo();
  hostVideo.currentTime = 12;
  const items: SharedItem[] = [];
  let status = "";
  const host = startSync(
    a,
    false,
    () => assert.fail("guest cannot select arbitrary sources"),
    (text) => {
      status = text;
    },
  );
  const guest = startSync(
    b,
    true,
    (item) => items.push(item),
    () => {},
  );
  try {
    host.attach(hostVideo.element(), mediaHash);
    flush();
    assert.equal(items[0].media.title, "Teste");
    guest.attach(guestVideo.element(), "");
    flush();
    assert.equal(guestVideo.currentTime, 12);
    guest.command("play", 12);
    flush();
    assert.ok(!hostVideo.paused && !guestVideo.paused);
    host.command("seek", 43);
    flush();
    assert.equal(guestVideo.currentTime, 43);
    guestVideo.dispatchEvent(new Event("waiting"));
    flush();
    assert.ok(hostVideo.paused);
    assert.match(status, /Esperando/);
    guestVideo.dispatchEvent(new Event("canplay"));
    flush();
    assert.equal(status, "");
    assert.equal(hostVideo.paused, false);
    hostVideo.dispatchEvent(new Event("waiting"));
    flush();
    assert.ok(guestVideo.paused);
    hostVideo.dispatchEvent(new Event("playing"));
    flush();
    assert.ok(!guestVideo.paused);
    guestVideo.currentTime = 42.8;
    host.command("play", 43);
    flush();
    assert.equal(guestVideo.playbackRate, 1.05);
    host.command("pause", 43);
    flush();
    assert.equal(guestVideo.playbackRate, 1);
    assert.ok(hostVideo.paused && guestVideo.paused);
    guest.command("seek", 55);
    flush();
    assert.equal(hostVideo.currentTime, 55);
    assert.ok(hostVideo.paused && guestVideo.paused);
  } finally {
    guest.close();
    host.close();
  }
});

test("episode changes reuse the connection and ignore old or invalid commands", () => {
  const { a, b, flush } = link();
  const items: SharedItem[] = [];
  let advances = 0;
  const host = startSync(
    a,
    false,
    () => assert.fail(),
    () => {},
  );
  const guest = startSync(
    b,
    true,
    (item) => items.push(item),
    () => {},
  );
  try {
    const detach = host.attach(
      new TestVideo().element(),
      mediaHash,
      () => advances++,
    );
    flush();
    guest.attach(new TestVideo().element(), "");
    guest.next();
    guest.next();
    flush();
    assert.equal(advances, 1);
    detach();
    const video = new TestVideo();
    host.attach(video.element(), mediaHash);
    guest.command("seek", 60);
    flush();
    assert.deepEqual(
      items.map((m) => m.hasNext),
      [true, false],
    );
    assert.equal(video.currentTime, 0);
    b.send("invalid");
    b.send(
      JSON.stringify({
        type: "command",
        sequence: 2,
        action: "seek",
        position: -10,
      }),
    );
    b.send(JSON.stringify({ type: "media", sequence: 3, hash: mediaHash }));
    flush();
    assert.equal(video.currentTime, 0);
  } finally {
    host.close();
    guest.close();
  }
});

test("invitation codes only accept WebRTC data channels", () => {
  const id = "a".repeat(24);
  const sdp = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
  const code = (value: string) =>
    id + "." + Buffer.from(value).toString("base64url");
  assert.deepEqual(parseCode(code(sdp)), { id, sdp });
  for (const invalid of [
    "",
    code("text"),
    code(sdp + "m=audio 9 RTP/AVP 0\r\n"),
    "a".repeat(33000),
  ])
    assert.throws(() => parseCode(invalid));
});
