import assert from "node:assert/strict";
import { test } from "node:test";
import { createPeer, gather } from "../src/lib/together-peer";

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

test("a suspended guest can return after an early ICE failure, with a bounded wait", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const original = globalThis.RTCPeerConnection;
  const channel = { readyState: "connecting", close() {} };
  const peer = {
    connectionState: "failed",
    createDataChannel: () => channel,
    close() {},
  };
  globalThis.RTCPeerConnection = class {
    constructor() {
      return peer;
    }
  } as unknown as typeof RTCPeerConnection;
  try {
    let opened = 0,
      failed = 0;
    const start = () =>
      createPeer(
        undefined,
        () => {
          opened++;
        },
        () => {
          failed++;
        },
      );
    const connection = start();
    const transport = peer as unknown as RTCPeerConnection;
    const data = channel as unknown as RTCDataChannel;
    transport.onconnectionstatechange!(new Event("connectionstatechange"));
    t.mock.timers.tick(55000);
    assert.equal(failed, 0);
    channel.readyState = "open";
    data.onopen!(new Event("open"));
    t.mock.timers.tick(90000);
    assert.equal(opened, 1);
    assert.equal(failed, 0);
    connection.close();
    channel.readyState = "connecting";
    start();
    transport.onconnectionstatechange!(new Event("connectionstatechange"));
    t.mock.timers.tick(90000);
    assert.equal(failed, 1);
  } finally {
    if (original) globalThis.RTCPeerConnection = original;
    else Reflect.deleteProperty(globalThis, "RTCPeerConnection");
  }
});
