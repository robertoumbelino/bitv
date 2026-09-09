import { isAdult, stableId } from "@/lib/media";
import { corePlayIdentityUrl } from "@/lib/connection";
import type { Episode, Media } from "@/types/media";
function resolveHttp(value: string, base: string): string | undefined {
  try {
    const url = new URL(value.trim(), base);
    return /^https?:$/.test(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
export function parseM3U(
  text: string,
  base: string,
): { items: Media[]; epgUrl?: string } {
  if (!text.trimStart().startsWith("#EXTM3U"))
    throw new Error("O endereço não retornou uma playlist M3U válida.");
  const items: Media[] = [],
    series = new Map<string, Media>(),
    seen = new Set<string>();
  let pending: { title: string; attrs: Record<string, string> } | undefined;
  let epgUrl: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("#EXTM3U")) {
      const match = line.match(
        /(?:url-tvg|x-tvg-url|tvg-url)=["']([^"']+)["']/i,
      );
      if (match) epgUrl = resolveHttp(match[1].split(",")[0], base);
    } else if (line.startsWith("#EXTINF:")) {
      const attrs: Record<string, string> = {};
      for (const m of line.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        attrs[m[1].toLowerCase()] = m[2] ?? m[3];
      let quote = "",
        comma = -1;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quote) {
          if (c === quote) quote = "";
        } else if (c === '"' || c === "'") quote = c;
        else if (c === ",") {
          comma = i;
          break;
        }
      }
      pending = {
        attrs,
        title:
          (comma >= 0 ? line.slice(comma + 1) : attrs["tvg-name"])?.trim() ||
          "Sem título",
      };
    } else if (line.startsWith("#EXTGRP:") && pending) {
      pending.attrs["group-title"] ||= line.slice(8).trim();
    } else if (line && !line.startsWith("#") && pending) {
      const streamUrl = resolveHttp(line, base),
        { title, attrs } = pending;
      pending = undefined;
      if (!streamUrl || seen.has(streamUrl)) continue;
      seen.add(streamUrl);
      const category = attrs["group-title"] || "Sem categoria",
        image = resolveHttp(attrs["tvg-logo"] || "", base);
      const adult = isAdult(`${category} ${title}`);
      const episodeMatch =
        title.match(/(?:\s|[-.])S(\d{1,3})\s*[. -]*E(\d{1,4})(?:\b|\s)/i) ||
        title.match(/(?:\s|[-.])(\d{1,2})x(\d{1,3})(?:\b|\s)/i);
      const isSeries =
        !!episodeMatch ||
        /\/series\//i.test(streamUrl) ||
        /s[eé]ries/i.test(category);
      if (isSeries) {
        const seriesTitle = episodeMatch
          ? title
              .slice(0, episodeMatch.index)
              .trim()
              .replace(/[-:·.]\s*$/, "")
          : title;
        const key = stableId(`${category}:${seriesTitle}`),
          id = `series:${key}`;
        let item = series.get(id);
        if (!item) {
          item = {
            id,
            kind: "series",
            title: seriesTitle,
            category,
            image: attrs["tvg-logo"] ? image : undefined,
            adult,
            episodes: [],
          };
          series.set(id, item);
          items.push(item);
        }
        const episode: Episode = {
          id: `ep:${stableId(corePlayIdentityUrl(streamUrl))}`,
          title,
          season: episodeMatch ? Number(episodeMatch[1]) : 1,
          number: episodeMatch
            ? Number(episodeMatch[2])
            : (item.episodes?.length || 0) + 1,
          streamUrl,
        };
        item.episodes!.push(episode);
      } else {
        const kind =
          /\/movie\/|\.(mp4|mkv|avi|mov)(?:\?|$)/i.test(streamUrl) ||
          /filmes|movies|vod/i.test(category)
            ? "movie"
            : "channel";
        items.push({
          id: `${kind}:${stableId(corePlayIdentityUrl(streamUrl))}`,
          kind,
          title,
          category,
          image: attrs["tvg-logo"] ? image : undefined,
          streamUrl,
          adult,
          tvgId: attrs["tvg-id"],
        });
      }
    }
  }
  for (const item of series.values())
    item.episodes!.sort((a, b) => a.season - b.season || a.number - b.number);
  if (!items.length)
    throw new Error(
      "A playlist não contém streams HTTP ou HTTPS reconhecidos.",
    );
  return { items, epgUrl };
}
