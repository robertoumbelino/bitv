import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { invitationFromRoute } from "./together-link";

// V1's preset dictionary is part of the wire format. Common SDP lines take
// only a few bytes, while uncommon lines and every ICE candidate survive.
const dictionary = strToU8(
  [
    "v=0",
    "o=- 0 2 IN IP4 127.0.0.1",
    "s=-",
    "t=0 0",
    "a=group:BUNDLE 0",
    "a=extmap-allow-mixed",
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    "a=candidate:0 1 udp 2113937151 host.local 9 typ host generation 0 network-cost 999",
    "a=candidate:1 1 udp 1677729535 0.0.0.0 9 typ srflx raddr 0.0.0.0 rport 0 generation 0 network-cost 999",
    "a=ice-ufrag:",
    "a=ice-pwd:",
    "a=ice-options:trickle",
    "a=fingerprint:sha-256 ",
    "a=setup:active",
    "a=setup:actpass",
    "a=mid:0",
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    "",
  ].join("\r\n"),
);

const limit = 32000;

export function encodeCode(id: string, sdp: string, legacy = false) {
  if (legacy) {
    // An invitation from an older tab needs an answer it can still read.
    return (
      id +
      "." +
      btoa(sdp).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
    );
  }
  const bytes = strToU8(id + sdp);
  if (bytes.length > limit) throw new Error("Código muito longo.");
  const compressed = deflateSync(bytes, { dictionary });
  // Keep V1 alphanumeric so link separators are unambiguous.
  const body = btoa(String.fromCharCode(...compressed))
    .replace(/=+$/, "")
    .replaceAll("Z", "ZZ")
    .replaceAll("+", "Zp")
    .replaceAll("/", "Zs");
  const code = "V1" + body.length.toString(36).padStart(3, "0") + body;
  if (code.length > limit) throw new Error("Código muito longo.");
  return code;
}

export function parseCode(input: string) {
  if (input.length > limit) throw new Error("Código muito longo.");
  const code = input.replace(/[\s\u200B]/g, "");
  const legacy = /^([a-f0-9]{24})\.([A-Za-z0-9_-]+)$/.exec(code);
  let id: string, sdp: string;
  if (legacy) {
    id = legacy[1];
    sdp = atob(legacy[2].replaceAll("-", "+").replaceAll("_", "/"));
  } else {
    const body = code.slice(5);
    if (
      !/^V1[a-z0-9]{3}(?:[A-Ya-z0-9]|Z[Zps])+$/.test(code) ||
      body.length !== parseInt(code.slice(2, 5), 36)
    )
      throw new Error("Código inválido.");
    const base64 = body.replace(/Z[Zps]/g, (pair) =>
      pair === "ZZ" ? "Z" : pair === "Zp" ? "+" : "/",
    );
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const plain = inflateSync(bytes, {
      dictionary,
      out: new Uint8Array(limit + 1),
    });
    if (plain.length > limit) throw new Error("Código muito longo.");
    const text = strFromU8(plain);
    id = text.slice(0, 24);
    sdp = text.slice(24);
  }
  if (
    !/^[a-f0-9]{24}$/.test(id) ||
    !sdp.startsWith("v=0") ||
    !/^m=application /m.test(sdp) ||
    /^m=(?!application )/m.test(sdp)
  )
    throw new Error("Convite inválido.");
  return { id, sdp };
}

export function readInvitation(value: string) {
  const input = value
    .replace(/[\s\u200B]/g, "")
    .replace(/[.,;!?]+$/, "");
  try {
    let code = input;
    if (/^(https?:\/\/|\/|#)/i.test(input)) {
      const url = new URL(input, "http://localhost/j");
      code = invitationFromRoute(url.pathname, url.hash) ?? "";
    }
    // Older base64url invitations can contain meaningful hyphens.
    if (code.startsWith("V1")) code = code.replaceAll("-", "");
    const { sdp } = parseCode(code);
    return sdp.includes("a=candidate:") ? code : null;
  } catch {
    return null;
  }
}
