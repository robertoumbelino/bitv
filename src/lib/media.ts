import type { Episode, Media } from "@/types/media";
export function stableId(value: string): string {
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < value.length; i++) {
    a = Math.imul(a ^ value.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ value.charCodeAt(i);
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export function searchKey(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
export function isAdult(text: string): boolean {
  return /\b(xxx|adult[oa]s?|onlyfans|privacy|porno\w*)\b/i.test(text);
}
export function durationLabel(seconds?: number): string {
  if (!seconds || !Number.isFinite(seconds)) return "";
  const h = Math.floor(seconds / 3600),
    m = Math.floor(seconds / 60) % 60;
  return h ? `${h}h ${m ? `${m}min` : ""}`.trim() : `${m}min`;
}
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return s >= 3600
    ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`
    : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export function parseDuration(value: unknown): number | undefined {
  if (typeof value === "number") return value > 0 ? value : undefined;
  if (typeof value !== "string" || !value) return undefined;
  const parts = value.split(":").map(Number);
  const seconds = parts.reduce((total, n) => total * 60 + n, 0);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}
export function nextEpisode(
  episodes: Episode[],
  currentId: string,
): Episode | undefined {
  const sorted = [...episodes].sort(
    (a, b) => a.season - b.season || a.number - b.number,
  );
  const index = sorted.findIndex((e) => e.id === currentId);
  return index < 0 ? undefined : sorted[index + 1];
}
export function categoryLabel(value: string): string {
  return value.replace(/^(canais|filmes|s[eé]ries)\s*[|·-]\s*/i, "");
}
export function canFeature(item: Media): boolean {
  return item.kind !== "channel" && !item.adult && !!item.image;
}
export function publicImage(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      /(?:username|password|token|auth)=/i.test(url.search)
    )
      return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}
