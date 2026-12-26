import { encodeCode, parseCode } from "./together-code";

function hasMappedAddress(sdp = "") {
  return /^a=candidate:.* typ (srflx|relay)\b/m.test(sdp);
}

// With manual signaling there is no way to send late candidates once the
// code has been copied. Don't settle for local addresses while STUN is slow.
export function gather(peer: RTCPeerConnection, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    let settle: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(finish, 12000);
    function finish() {
      clearTimeout(deadline);
      clearTimeout(settle);
      signal.removeEventListener("abort", finish);
      peer.onicegatheringstatechange = null;
      peer.onicecandidate = null;
      resolve();
    }
    function check() {
      if (signal.aborted || peer.iceGatheringState === "complete")
        return finish();
      // Allow other interfaces to finish without waiting for a blocked one.
      if (hasMappedAddress(peer.localDescription?.sdp)) {
        clearTimeout(settle);
        settle = setTimeout(finish, 1200);
      }
    }
    signal.addEventListener("abort", finish);
    peer.onicegatheringstatechange = check;
    peer.onicecandidate = check;
    check();
  });
}

type Failure = "no-mapping" | "unreachable" | "channel";
const connectTimeout = 90000;

export function createPeer(
  invitation: string | undefined,
  connected: (channel: RTCDataChannel) => void,
  disconnected: (reason: Failure) => void,
) {
  const offer = invitation === undefined ? null : parseCode(invitation);
  const id =
    offer?.id ??
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const peer = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
    ],
  });
  const channel = peer.createDataChannel("bitv", { negotiated: true, id: 0 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = new AbortController();
  let mapped = hasMappedAddress(offer?.sdp);
  let reachedPeer = false;
  function close() {
    if (controller.signal.aborted) return;
    controller.abort();
    clearTimeout(timer);
    channel.onmessage =
      channel.onopen =
      channel.onclose =
      channel.onerror =
        null;
    peer.onconnectionstatechange = null;
    peer.oniceconnectionstatechange = null;
    channel.close();
    peer.close();
  }
  function fail() {
    if (controller.signal.aborted) return;
    close();
    disconnected(
      reachedPeer ? "channel" : mapped ? "unreachable" : "no-mapping",
    );
  }
  function stopTimeout() {
    clearTimeout(timer);
    timer = undefined;
  }
  channel.onopen = () => {
    stopTimeout();
    connected(channel);
  };
  channel.onclose = channel.onerror = fail;
  peer.oniceconnectionstatechange = () => {
    if (["connected", "completed"].includes(peer.iceConnectionState))
      reachedPeer = true;
  };
  peer.onconnectionstatechange = () => {
    // A suspended phone can still answer ICE checks after the first "failed"
    // event. Keep the original connection and its negotiated channel alive.
    if (["failed", "disconnected"].includes(peer.connectionState))
      timer ??= setTimeout(fail, connectTimeout);
    if (peer.connectionState === "connected" && channel.readyState === "open")
      stopTimeout();
  };
  return {
    close,
    async prepare() {
      if (offer)
        await peer.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      await peer.setLocalDescription(
        offer ? await peer.createAnswer() : await peer.createOffer(),
      );
      await gather(peer, controller.signal);
      controller.signal.throwIfAborted();
      const sdp = peer.localDescription?.sdp;
      if (!sdp?.includes("a=candidate:"))
        throw new Error("Sem endereço disponível.");
      mapped ||= hasMappedAddress(sdp);
      return encodeCode(id, sdp, invitation?.includes("."));
    },
    async accept(code: string) {
      const answer = parseCode(code);
      if (offer || id !== answer.id || !answer.sdp.includes("a=candidate:"))
        throw new Error("Código de outro convite.");
      await peer.setRemoteDescription({ type: "answer", sdp: answer.sdp });
      mapped ||= hasMappedAddress(answer.sdp);
      if (!controller.signal.aborted && channel.readyState !== "open") {
        stopTimeout();
        timer = setTimeout(fail, connectTimeout);
      }
    },
  };
}
