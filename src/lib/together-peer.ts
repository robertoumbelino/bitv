// One complete SDP per side. No signaling server or relay. STUN discovers
// public addresses, and never receives a playlist, a video or player commands.
export const invitePrefix = "#together=";

function encode(id: string, sdp: string) {
  return (
    id +
    "." +
    btoa(sdp).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
  );
}

export function parseCode(code: string) {
  if (code.length > 32000) throw new Error("Código muito longo.");
  const parts = /^([a-f0-9]{24})\.([A-Za-z0-9_-]+)$/.exec(code.trim());
  if (!parts) throw new Error("Código inválido.");
  const sdp = atob(parts[2].replaceAll("-", "+").replaceAll("_", "/"));
  if (
    !sdp.startsWith("v=0") ||
    !/^m=application /m.test(sdp) ||
    /^m=(?!application )/m.test(sdp)
  )
    throw new Error("Convite inválido.");
  return { id: parts[1], sdp };
}

function gather(peer: RTCPeerConnection) {
  if (peer.iceGatheringState === "complete") return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(finish, 4500);
    function finish() {
      clearTimeout(timer);
      peer.onicegatheringstatechange = null;
      resolve();
    }
    peer.onicegatheringstatechange = () => {
      if (peer.iceGatheringState === "complete") finish();
    };
  });
}

export function createPeer(
  invitation: string | undefined,
  connected: (channel: RTCDataChannel) => void,
  disconnected: () => void,
) {
  const offer = invitation === undefined ? null : parseCode(invitation);
  const id =
    offer?.id ??
    Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
  const peer = new RTCPeerConnection({
    iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
  });
  const channel = peer.createDataChannel("bitv", { negotiated: true, id: 0 });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  function close() {
    closed = true;
    clearTimeout(timer);
    channel.onmessage =
      channel.onopen =
      channel.onclose =
      channel.onerror =
        null;
    peer.onconnectionstatechange = null;
    channel.close();
    peer.close();
  }
  function fail() {
    if (closed) return;
    close();
    disconnected();
  }
  channel.onopen = () => {
    clearTimeout(timer);
    connected(channel);
  };
  channel.onclose = channel.onerror = fail;
  peer.onconnectionstatechange = () => {
    if (peer.connectionState === "failed") fail();
    if (peer.connectionState === "disconnected") {
      clearTimeout(timer);
      timer = setTimeout(fail, 10000);
    }
    if (peer.connectionState === "connected") clearTimeout(timer);
  };
  return {
    close,
    async prepare() {
      if (offer)
        await peer.setRemoteDescription({ type: "offer", sdp: offer.sdp });
      await peer.setLocalDescription(
        offer ? await peer.createAnswer() : await peer.createOffer(),
      );
      await gather(peer);
      const sdp = peer.localDescription?.sdp;
      if (!sdp?.includes("a=candidate:"))
        throw new Error("Sem endereço disponível.");
      return encode(id, sdp);
    },
    async accept(code: string) {
      const answer = parseCode(code);
      if (offer || id !== answer.id)
        throw new Error("Código de outro convite.");
      await peer.setRemoteDescription({ type: "answer", sdp: answer.sdp });
      if (channel.readyState !== "open") timer = setTimeout(fail, 25000);
    },
  };
}
