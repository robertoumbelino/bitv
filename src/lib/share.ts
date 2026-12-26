import type { Episode, Media } from "@/types/media";
import { validateUrl } from "./direct-fetch";

export const sharePrefix = "#share=";

// Keep the authenticated stream in the fragment, outside the HTTP request.
// Base64url is only transport encoding. Anyone holding the link can read it.
export function shareUrl(origin: string, media: Media, episode?: Episode) {
  const stream = episode?.streamUrl || media.streamUrl;
  if (!stream) throw new Error("Transmissão indisponível.");
  const data = JSON.stringify({
    kind: media.kind,
    title: media.title,
    url: validateUrl(stream).href,
    episode: episode && {
      title: episode.title,
      season: episode.season,
      number: episode.number,
    },
  });
  const bytes = new TextEncoder().encode(data);
  const encoded = btoa(
    Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""),
  )
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  return new URL("/" + sharePrefix + encoded, origin).href;
}

export function readShare(
  hash: string,
): { media: Media; episode?: Episode } | null {
  if (!hash.startsWith(sharePrefix)) return null;
  try {
    const encoded = hash.slice(sharePrefix.length);
    const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const { kind, title, url, episode } = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (
      !["channel", "movie", "series"].includes(kind) ||
      typeof title !== "string" ||
      !title.trim() ||
      typeof url !== "string"
    )
      return null;
    const streamUrl = validateUrl(url).href;
    const media: Media = {
      id: "shared",
      kind,
      title,
      category: "",
      adult: false,
    };
    if (kind !== "series") return { media: { ...media, streamUrl } };
    if (
      typeof episode?.title !== "string" ||
      !Number.isSafeInteger(episode.season) ||
      episode.season < 0 ||
      !Number.isSafeInteger(episode.number) ||
      episode.number < 0
    )
      return null;
    return {
      media,
      episode: {
        id: "shared-episode",
        title: episode.title,
        season: episode.season,
        number: episode.number,
        streamUrl,
      },
    };
  } catch {
    return null;
  }
}
