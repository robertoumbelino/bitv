import assert from "node:assert/strict";
import { test } from "node:test";
import { gather } from "../src/lib/together-peer";

function gatheringPeer() {
  return {
    iceGatheringState: "gathering",
    localDescription: {
      sdp: "a=candidate:0 1 udp 1 phone.local 12345 typ host\r\n",
    },
  } as RTCPeerConnection;
}

test("late STUN results survive the manual copy step even with one stalled interface", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const peer = gatheringPeer();
  let ready = false;
  const pending = gather(peer, new AbortController().signal).then(() => {
    ready = true;
  });
  t.mock.timers.tick(5200);
  await Promise.resolve();
  assert.equal(ready, false);
  Object.assign(peer.localDescription!, {
    sdp:
      peer.localDescription!.sdp +
      "a=candidate:1 1 udp 1 192.0.2.1 12346 typ srflx\r\n",
  });
  peer.onicecandidate!({} as RTCPeerConnectionIceEvent);
  t.mock.timers.tick(1200);
  await pending;
  assert.equal(ready, true);
  assert.equal(peer.onicecandidate, null);
  assert.equal(peer.onicegatheringstatechange, null);
});

test("local-only gathering finishes immediately on completion or at the deadline", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const peer = gatheringPeer();
  const signal = new AbortController().signal;
  const pending = gather(peer, signal);
  t.mock.timers.tick(12000);
  await pending;
  const next = gather(peer, signal);
  Object.assign(peer, { iceGatheringState: "complete" });
  peer.onicegatheringstatechange!(new Event("icegatheringstatechange"));
  await next;
  await gather(peer, signal);
});

test("cancelling an invitation removes gathering handlers without waiting for a timeout", async () => {
  const peer = gatheringPeer();
  const controller = new AbortController();
  const pending = gather(peer, controller.signal);
  controller.abort();
  await pending;
  assert.equal(peer.onicecandidate, null);
  assert.equal(peer.onicegatheringstatechange, null);
});
