import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  encodeCode,
  parseCode,
  readInvitation,
} from "../src/lib/together-code";
import { invitationFromRoute, invitationUrl } from "../src/lib/together-link";
import { startSync, type SharedItem } from "../src/lib/together-sync";
import { shareUrl } from "../src/lib/share";

class TestVideo extends EventTarget {
  buffered = { length: 1, start: () => 0, end: () => this.duration };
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

const invitationId = "1234567890abcdef0123cdef";
const exampleSdp = [
  "v=0",
  "o=- 170284818184452730 2 IN IP4 127.0.0.1",
  "s=-",
  "t=0 0",
  "a=group:BUNDLE 0",
  "a=extmap-allow-mixed",
  "a=msid-semantic: WMS",
  "m=application 51000 UDP/DTLS/SCTP webrtc-datachannel",
  "c=IN IP4 192.0.2.5",
  "a=candidate:12345278 1 udp 2113937151 client.local 51000 typ host generation 0 network-cost 999",
  "a=candidate:23456789 1 udp 1677729535 192.0.2.5 51000 typ srflx raddr 0.0.0.0 rport 0 generation 0 network-cost 999",
  "a=ice-ufrag:iJk9",
  "a=ice-pwd:FAKEcredential+ZZ/987654",
  "a=ice-options:trickle",
  "a=fingerprint:sha-256 " +
    Array.from({ length: 32 }, (_, i) =>
      (i * 7).toString(16).padStart(2, "0"),
    ).join(":"),
  "a=setup:actpass",
  "a=mid:0",
  "a=sctp-port:5000",
  "a=max-message-size:262144",
  "a=x-extra:optional SDP attribute",
  "",
].join("\r\n");

test("mobile invitations and answers use one compact alphanumeric token and retain every SDP line", () => {
  for (const sdp of [exampleSdp, exampleSdp.replace("actpass", "active")]) {
    const code = encodeCode(invitationId, sdp);
    const old = encodeCode(invitationId, sdp, true);
    assert.match(code, /^[A-Za-z0-9]+$/);
    assert.ok(code.length < old.length / 2);
    assert.deepEqual(parseCode(code), { id: invitationId, sdp });
    assert.deepEqual(parseCode(old), parseCode(code));
    assert.equal(readInvitation("http://bitv.surge.sh/#together=" + old), old);
    assert.equal(
      readInvitation(
        "http://bitv.surge.sh/j#" +
          code.slice(0, 75) +
          " \n\u200B" +
          code.slice(75) +
          ".",
      ),
      code,
    );
  }
});
test(
  "Apple detects the full invite as one clickable link",
  {
    skip: process.platform !== "darwin",
  },
  () => {
    const code = encodeCode(invitationId, exampleSdp);
    const links = [code, code.repeat(4)].map((value) =>
      invitationUrl("http://bitv.surge.sh", value),
    );
    const detected = execFileSync(
      "swift",
      [
        "-e",
        `
    import Foundation
    let detector = try NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    for link in CommandLine.arguments.dropFirst() {
      let range = NSRange(link.startIndex..., in: link)
      print(detector.firstMatch(in: link, range: range)?.url?.absoluteString ?? "")
    }
    `,
        ...links,
      ],
      { encoding: "utf8" },
    );
    assert.deepEqual(detected.trim().split("\n"), links);
  },
);
test("invites use short groups and keep connection details out of the HTTP request", () => {
  const code = encodeCode(invitationId, exampleSdp);
  const link = invitationUrl("http://bitv.surge.sh", code);
  const url = new URL(link);
  assert.equal(url.pathname + url.search, "/j");
  assert.match(url.hash, /^#(?:[A-Za-z0-9]{96}-)+[A-Za-z0-9]{1,96}$/);
  assert.equal(
    readInvitation(invitationFromRoute(url.pathname, url.hash)!),
    code,
  );
  assert.equal(readInvitation(link), code);
  assert.equal(
    readInvitation("http://bitv.surge.sh/j/" + code + "/?source=chat"),
    code,
  );
  assert.equal(readInvitation("http://bitv.surge.sh/j#" + code), code);
  assert.equal(readInvitation(link.split("-")[0]), null);
  assert.equal(readInvitation(link.slice(0, -1)), null);
  assert.equal(
    readInvitation(link.slice(0, 70) + "\n" + link.slice(70) + "."),
    code,
  );
  assert.equal(invitationFromRoute("/j", ""), "");
  assert.equal(invitationFromRoute("/j/", ""), "");
  assert.equal(invitationFromRoute("/", "#share=video"), undefined);
  assert.equal(invitationFromRoute("/watch/series", ""), undefined);
});
test("truncated invitations fall back to manual paste instead of attempting a connection", () => {
  const code = encodeCode(invitationId, exampleSdp);
  for (const input of [
    "",
    "http://bitv.surge.sh/j",
    "http://bitv.surge.sh/j/" + code.slice(0, -1),
    "#",
    code.slice(0, 30),
    code.slice(0, -1),
    code + "extra",
    code.replace("V1", "V2"),
  ]) {
    assert.equal(readInvitation(input), null);
  }
  assert.throws(() =>
    parseCode(encodeCode(invitationId, exampleSdp + "m=audio 9 RTP/AVP 0\r\n")),
  );
});

test("a metadata-only guest can start at the host position before canplay", () => {
  const { a, b, flush } = link();
  const hostVideo = new TestVideo(),
    guestVideo = new TestVideo();
  guestVideo.readyState = 0;
  hostVideo.currentTime = 47;
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  try {
    host.attach(hostVideo.element(), mediaHash);
    flush();
    guest.attach(guestVideo.element(), "");
    flush();
    guestVideo.readyState = 1;
    guestVideo.dispatchEvent(new Event("loadedmetadata"));
    flush();
    assert.equal(guestVideo.currentTime, 47);
    guest.command("play", 47);
    flush();
    assert.equal(hostVideo.paused, false);
    assert.equal(guestVideo.paused, false);
  } finally {
    guest.close();
    host.close();
  }
});

test("a guest leaving buffering does not jump back to stale positions", () => {
  const { a, b, flush } = link();
  const hostVideo = new TestVideo(),
    guestVideo = new TestVideo();
  hostVideo.currentTime = 25;
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  try {
    host.attach(hostVideo.element(), mediaHash);
    flush();
    guest.attach(guestVideo.element(), "");
    flush();
    host.command("play", 25);
    flush();
    guestVideo.dispatchEvent(new Event("waiting"));
    guestVideo.currentTime = 26;
    guestVideo.dispatchEvent(new Event("canplay"));
    assert.equal(guestVideo.currentTime, 26);
    flush();
    host.command("seek", 60);
    flush();
    assert.equal(guestVideo.currentTime, 60);
  } finally {
    guest.close();
    host.close();
  }
});

test("retry media delivery when the phone attaches its listener late", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const items: SharedItem[] = [];
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  host.attach(new TestVideo().element(), mediaHash);
  flush();
  const guest = startSync(
    b,
    true,
    (item) => items.push(item),
    () => {},
  );
  try {
    t.mock.timers.tick(3000);
    flush();
    assert.equal(items.length, 1);
    guest.attach(new TestVideo().element(), "");
    flush();
    t.mock.timers.tick(3000);
    flush();
    assert.equal(items.length, 1);
  } finally {
    guest.close();
    host.close();
  }
});

test("a frozen guest with no waiting event stops the host until frames advance", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const hostVideo = new TestVideo(),
    guestVideo = new TestVideo();
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  try {
    host.attach(hostVideo.element(), mediaHash);
    flush();
    guest.attach(guestVideo.element(), "");
    flush();
    host.command("play", 0);
    flush();
    guestVideo.readyState = 2;
    for (let i = 1; i <= 2; i++) {
      hostVideo.currentTime = i;
      t.mock.timers.tick(1000);
      flush();
      assert.equal(guestVideo.currentTime, 0);
    }
    assert.equal(hostVideo.paused, true);
    guestVideo.readyState = 4;
    guestVideo.currentTime = 0.45;
    t.mock.timers.tick(1000);
    flush();
    assert.equal(hostVideo.paused, false);
  } finally {
    guest.close();
    host.close();
  }
});

test("when autoplay is blocked a single tap restarts both players", async () => {
  const { a, b, flush } = link();
  const hostVideo = new TestVideo(),
    guestVideo = new TestVideo();
  let status = "";
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    (text) => {
      status = text;
    },
  );
  try {
    host.attach(hostVideo.element(), mediaHash);
    flush();
    guest.attach(guestVideo.element(), "");
    flush();
    guestVideo.play = async () => {
      throw new DOMException("Tap required", "NotAllowedError");
    };
    host.command("play", 0);
    flush();
    await Promise.resolve();
    flush();
    assert.equal(hostVideo.paused, true);
    assert.match(status, /Toque/);
    guestVideo.play = TestVideo.prototype.play;
    guest.command("play", 0);
    flush();
    assert.equal(status, "");
    assert.equal(hostVideo.paused, false);
    assert.equal(guestVideo.paused, false);
  } finally {
    guest.close();
    host.close();
  }
});

test("a buffered guest frozen on the first frame resumes without a seek or a source reload", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  let plays = 0;
  phone.play = async () => {
    plays++;
    phone.paused = false;
    phone.dispatchEvent(new Event("playing"));
  };
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    guest.command("play", 0);
    flush();
    await Promise.resolve();
    for (let i = 1; i <= 4; i++) {
      if (!pc.paused) pc.currentTime += 1;
      t.mock.timers.tick(1000);
      flush();
      assert.equal(phone.currentTime, 0);
    }
    assert.equal(
      plays,
      2,
      "try one pause/play when the video reports playing but no frame advances",
    );
    assert.equal(pc.paused, true, "playing events alone do not prove recovery");
    phone.currentTime = 0.6;
    t.mock.timers.tick(1000);
    flush();
    assert.equal(pc.paused, false);
  } finally {
    host.close();
    guest.close();
  }
});

test("no speed changes or automatic jumps outside the buffered range during startup", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  Object.assign(phone, {
    buffered: { length: 1, start: () => 0, end: () => 0.9 },
  });
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    guest.command("play", 0);
    flush();
    pc.currentTime = 1.4;
    t.mock.timers.tick(1000);
    flush();
    assert.equal(phone.playbackRate, 1);
    assert.equal(phone.currentTime, 0);
    host.command("seek", 42);
    flush();
    assert.equal(phone.currentTime, 42);
  } finally {
    host.close();
    guest.close();
  }
});

test("simultaneous waiting keeps both downloads active until one player is ready", async () => {
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    guest.command("play", 0);
    flush();
    await Promise.resolve();
    pc.readyState = phone.readyState = 2;
    pc.dispatchEvent(new Event("waiting"));
    phone.dispatchEvent(new Event("waiting"));
    flush();
    assert.ok(
      !phone.paused && !pc.paused,
      "mutual waiting must not pause both videos",
    );
    pc.readyState = 4;
    pc.dispatchEvent(new Event("canplay"));
    flush();
    assert.ok(pc.paused && !phone.paused);
    phone.readyState = 4;
    phone.dispatchEvent(new Event("playing"));
    flush();
    assert.ok(!pc.paused && !phone.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("a tap before metadata survives loading before the host can answer", async () => {
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  Object.assign(phone, {
    readyState: 0,
    currentSrc: "https://provider.example/test.mp4",
  });
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
  );
  try {
    pc.currentTime = 25;
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    await guest.authorize();
    flush();
    guest.command("play", 0);
    phone.readyState = 1;
    phone.dispatchEvent(new Event("loadedmetadata"));
    assert.equal(phone.paused, false);
    assert.equal(phone.currentTime, 25);
    flush();
    assert.ok(pc.paused && !phone.paused);
    phone.currentTime += 0.2;
    phone.dispatchEvent(new Event("timeupdate"));
    flush();
    assert.ok(!pc.paused && !phone.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("touch guest keeps native speed, host follows and reports the guest's buffer", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
  );
  let plays = 0;
  phone.play = async () => {
    plays++;
    phone.paused = false;
  };
  try {
    pc.currentTime = 0.6;
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    await guest.authorize();
    flush();
    assert.equal(phone.currentTime, 0);
    plays = 0;
    guest.command("play", 0);
    flush();
    for (let i = 1; i <= 6; i++) {
      pc.currentTime = i + 0.6;
      phone.currentTime = i;
      t.mock.timers.tick(1000);
      flush();
      assert.equal(phone.currentTime, i);
      assert.equal(phone.playbackRate, 1);
      assert.equal(pc.playbackRate, 0.95);
    }
    assert.match(host.playbackInfo(), /reproduzindo · 6.0 s · 84.0 s/);
    assert.equal(host.playbackInfo(), guest.playbackInfo());
    t.mock.timers.tick(3000);
    flush();
    assert.ok(pc.paused);
    assert.equal(plays, 1, "do not interrupt native playback to retry");
    assert.match(host.playbackInfo(), /aguardando reprodução/);
    phone.currentTime += 0.5;
    phone.dispatchEvent(new Event("timeupdate"));
    flush();
    assert.ok(!pc.paused);
    host.command("seek", 42);
    flush();
    assert.equal(phone.currentTime, 42);
    guest.command("pause", 42);
    flush();
    assert.ok(pc.paused && phone.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("a stalled phone must advance before releasing the PC, even after reload and seek", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  pc.currentTime = 4;
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
  );
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    await guest.authorize();
    flush();
    host.command("play", 4);
    flush();
    t.mock.timers.tick(2000);
    flush();
    assert.ok(pc.paused);
    for (const event of [
      "canplay",
      "playing",
      "emptied",
      "loadedmetadata",
      "seeked",
      "playing",
    ]) {
      if (event === "emptied") phone.currentTime = 0;
      phone.dispatchEvent(new Event(event));
      t.mock.timers.tick(1000);
      flush();
      assert.ok(pc.paused, event + " alone does not prove playback");
    }
    phone.currentTime += 0.25;
    phone.dispatchEvent(new Event("timeupdate"));
    flush();
    assert.ok(!pc.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("mobile approval never starts playback, even when the PC was already playing", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const pcAccess: string[] = [],
    phoneAccess: string[] = [];
  let status = "";
  const host = startSync(
    a,
    false,
    () => {},
    (text) => {
      status = text;
    },
    false,
    (value) => pcAccess.push(value),
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
    (value) => phoneAccess.push(value),
  );
  try {
    pc.paused = false;
    pc.currentTime = 25;
    const pcPlays = t.mock.method(pc, "play");
    const phonePlays = t.mock.method(phone, "play");
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    assert.match(status, /liberar a reprodução/);
    host.command("play", 0);
    flush();
    assert.ok(pc.paused && phone.paused);
    await guest.authorize();
    flush();
    t.mock.timers.tick(5000);
    flush();
    assert.equal(pcPlays.mock.callCount(), 0);
    assert.equal(phonePlays.mock.callCount(), 0);
    assert.equal(pc.currentTime, 25);
    assert.equal(phone.currentTime, 25);
    assert.equal(status, "");
    assert.deepEqual(phoneAccess, ["required", "ready"]);
    assert.deepEqual(pcAccess, ["waiting", "ready"]);
    host.command("play", 0);
    flush();
    assert.ok(!pc.paused && !phone.paused);
    guest.command("pause", 0);
    flush();
    assert.ok(pc.paused && phone.paused);
    guest.command("play", 0);
    flush();
    assert.ok(!pc.paused && !phone.paused);
    assert.equal(phoneAccess.length, 2);
  } finally {
    host.close();
    guest.close();
  }
});

test("approving loads the native source once and seeks while paused before a guest play", async (t) => {
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const source = "https://provider.example/movie.mp4";
  const native = Object.assign(phone, {
    readyState: 0,
    src: "",
    getAttribute: (): string => native.src,
    load: t.mock.fn(),
  });
  const plays = t.mock.method(phone, "play");
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
  );
  try {
    pc.currentTime = 42;
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    assert.ok(guest.deferNativeSource(source));
    assert.equal(native.src, "");
    const approval = guest.authorize();
    assert.equal(native.src, source);
    assert.equal(native.load.mock.callCount(), 1);
    await approval;
    await guest.authorize();
    flush();
    phone.readyState = 4;
    phone.dispatchEvent(new Event("loadedmetadata"));
    phone.dispatchEvent(new Event("progress"));
    // Tap before the host has acknowledged preparation. Its paused
    // snapshots are still in transit when the guest starts the video.
    assert.equal(phone.currentTime, 42);
    assert.ok(pc.paused && phone.paused);
    assert.equal(plays.mock.callCount(), 0);
    assert.equal(native.load.mock.callCount(), 1);
    assert.equal(guest.deferNativeSource(source), false);
    guest.command("play", 42);
    flush();
    assert.ok(!pc.paused && !phone.paused);
    assert.equal(plays.mock.callCount(), 1);
  } finally {
    host.close();
    guest.close();
  }
});

test("a browser restriction only prompts for a tap after a real play request", async () => {
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const changes: string[] = [];
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
    (v) => changes.push(v),
  );
  const blocked = async () => {
    throw new DOMException("blocked", "NotAllowedError");
  };
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    phone.play = blocked;
    await guest.authorize();
    flush();
    assert.equal(changes.at(-1), "ready");
    host.command("play", 0);
    flush();
    await Promise.resolve();
    flush();
    assert.equal(changes.at(-1), "retry");
    assert.ok(pc.paused && phone.paused);
    await guest.authorize();
    flush();
    assert.equal(changes.at(-1), "retry");
    assert.ok(pc.paused);
    phone.play = TestVideo.prototype.play;
    await guest.authorize();
    flush();
    assert.ok(!pc.paused && !phone.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("phone prepares a short contiguous reserve once, without holding idle or fully buffered players", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const scenario of [
    "growing",
    "idle",
    "enough",
    "timeout",
    "suspended",
    "end",
    "closed",
  ]) {
    const { a, b, flush } = link();
    const pc = new TestVideo(),
      phone = new TestVideo();
    pc.currentTime = scenario === "end" ? 89 : 20;
    let end = pc.currentTime + (scenario === "enough" ? 5 : 1);
    Object.assign(phone, {
      networkState: scenario === "idle" ? 1 : 2,
      NETWORK_LOADING: 2,
      buffered: {
        length: 2,
        start: (i: number) => (i ? 70 : 0),
        end: (i: number) => (i ? 90 : end),
      },
    });
    const hostAccess: string[] = [],
      guestAccess: string[] = [];
    const host = startSync(
      a,
      false,
      () => {},
      () => {},
      false,
      (v) => hostAccess.push(v),
    );
    const guest = startSync(
      b,
      true,
      () => {},
      () => {},
      true,
      (v) => guestAccess.push(v),
    );
    try {
      host.attach(pc.element(), mediaHash);
      flush();
      guest.attach(phone.element(), "");
      flush();
      await guest.authorize();
      flush();
      assert.ok(pc.paused && phone.paused);
      if (!["idle", "enough", "end"].includes(scenario)) {
        assert.equal(guestAccess.at(-1), "preparing", scenario);
        assert.equal(hostAccess.at(-1), "preparing", scenario);
        host.command("play", pc.currentTime);
        flush();
        assert.ok(pc.paused && phone.paused);
        if (scenario === "closed") {
          guest.close();
          t.mock.timers.tick(5000);
          assert.equal(guestAccess.at(-1), "preparing");
          continue;
        }
        if (scenario === "growing") {
          end += 3;
          phone.dispatchEvent(new Event("progress"));
        } else if (scenario === "suspended") {
          Object.assign(phone, { networkState: 1 });
          phone.dispatchEvent(new Event("suspend"));
        } else t.mock.timers.tick(3000);
        flush();
      }
      assert.equal(hostAccess.at(-1), "ready", scenario);
      assert.equal(guestAccess.at(-1), "ready", scenario);
      host.command("play", pc.currentTime);
      flush();
      assert.ok(!pc.paused && !phone.paused);
      guest.command("pause", phone.currentTime);
      flush();
      assert.equal(guestAccess.at(-1), "ready");
    } finally {
      guest.close();
      host.close();
    }
  }
});

test("short buffered host seeks don't pause the phone but sustained stalls do", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
  );
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    await guest.authorize();
    flush();
    host.command("play", 0);
    flush();
    pc.seeking = true;
    pc.dispatchEvent(new Event("waiting"));
    t.mock.timers.tick(200);
    flush();
    assert.ok(!phone.paused);
    pc.dispatchEvent(new Event("canplay"));
    t.mock.timers.tick(500);
    flush();
    assert.ok(!phone.paused);
    pc.dispatchEvent(new Event("waiting"));
    t.mock.timers.tick(400);
    flush();
    assert.ok(phone.paused);
    pc.seeking = false;
    pc.dispatchEvent(new Event("playing"));
    flush();
    assert.ok(!phone.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("a visible frozen iPhone retries once with data, never while in PiP, then releases PC on motion", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
    true,
  );
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    await guest.authorize();
    flush();
    let plays = 0;
    phone.play = async () => {
      plays++;
      phone.paused = false;
    };
    host.command("play", 0);
    flush();
    const tick = () => {
      t.mock.timers.tick(1000);
      flush();
    };
    Object.assign(phone, { webkitPresentationMode: "picture-in-picture" });
    for (let i = 0; i < 5; i++) tick();
    assert.equal(plays, 1);
    assert.ok(pc.paused);
    Object.assign(phone, { webkitPresentationMode: "inline" });
    for (let i = 0; i < 6; i++) tick();
    assert.equal(plays, 2);
    assert.equal(phone.currentTime, 0);
    assert.ok(pc.paused);
    phone.currentTime = 0.3;
    phone.dispatchEvent(new Event("timeupdate"));
    flush();
    assert.ok(!pc.paused);
  } finally {
    host.close();
    guest.close();
  }
});

test("native floating video controls sync both ways without turning buffering into a pause command", () => {
  const { a, b, flush } = link();
  const pc = new TestVideo(),
    phone = new TestVideo();
  Object.assign(phone, { webkitPresentationMode: "picture-in-picture" });
  const host = startSync(
    a,
    false,
    () => {},
    () => {},
  );
  const guest = startSync(
    b,
    true,
    () => {},
    () => {},
  );
  try {
    host.attach(pc.element(), mediaHash);
    flush();
    guest.attach(phone.element(), "");
    flush();
    phone.paused = false;
    phone.dispatchEvent(new Event("play"));
    flush();
    assert.ok(!pc.paused);
    pc.dispatchEvent(new Event("waiting"));
    flush();
    assert.ok(phone.paused);
    phone.dispatchEvent(new Event("pause"));
    flush();
    pc.dispatchEvent(new Event("canplay"));
    flush();
    assert.ok(!pc.paused && !phone.paused);
    phone.paused = true;
    phone.dispatchEvent(new Event("pause"));
    flush();
    assert.ok(pc.paused);
  } finally {
    host.close();
    guest.close();
  }
});
