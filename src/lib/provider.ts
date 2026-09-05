import { parseM3U } from "@/lib/m3u/parser";
import { isAdult, parseDuration, publicImage } from "@/lib/media";
import type { Episode, Media, MediaKind, Program } from "@/types/media";
import { AppError, readLimited, directFetch } from "./direct-fetch";
type Row = Record<string, unknown>;
function obj(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
}
function str(value: unknown): string {
  return typeof value === "string"
    ? value
    : typeof value === "number"
      ? String(value)
      : "";
}
function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(obj) : [];
}
function rating(value: unknown): number | undefined {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= 10 ? n : undefined;
}
export function xtreamConfig(input: string) {
  const url = new URL(input),
    username = url.searchParams.get("username"),
    password = url.searchParams.get("password");
  if (!username || !password) return undefined;
  return { base: new URL(".", url).href, username, password };
}
export async function providerCall(
  source: string,
  action?: string,
  params: Record<string, string> = {},
) {
  const config = xtreamConfig(source);
  if (!config)
    throw new AppError("Esta playlist não oferece metadados Xtream.");
  const url = new URL("player_api.php", config.base);
  url.search = new URLSearchParams({
    username: config.username,
    password: config.password,
    ...(action ? { action } : {}),
    ...params,
  }).toString();
  const { response } = await directFetch(url.href);
  const text = await readLimited(response);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError("O provedor não retornou dados reconhecidos.", 502);
  }
}
export async function detectProvider(
  source: string,
): Promise<"xtream" | "m3u"> {
  if (!xtreamConfig(source)) return "m3u";
  try {
    const data = obj(await providerCall(source));
    const user = obj(data.user_info);
    if (Object.keys(user).length) {
      if (
        Number(user.auth) !== 1 ||
        str(user.status).toLowerCase() !== "active"
      )
        throw new AppError(
          "Sua playlist não foi autorizada. Confira as credenciais e a validade da assinatura.",
          401,
        );
      return "xtream";
    }
  } catch (error) {
    if (error instanceof AppError && error.status === 401) throw error;
  }
  return "m3u";
}
function streamUrl(source: string, type: string, id: string, ext: string) {
  const config = xtreamConfig(source)!;
  return new URL(
    `${type}/${encodeURIComponent(config.username)}/${encodeURIComponent(config.password)}/${encodeURIComponent(id)}.${/^[a-z0-9]+$/i.test(ext) ? ext : "mp4"}`,
    config.base,
  ).href;
}
function metadata(row: Row): Partial<Media> {
  const backdrops = Array.isArray(row.backdrop_path) ? row.backdrop_path : [];
  return {
    description: str(row.plot || row.description) || undefined,
    year:
      str(row.releaseDate || row.releasedate || row.year).slice(0, 4) ||
      undefined,
    genre: str(row.genre) || undefined,
    director: str(row.director) || undefined,
    cast: str(row.cast || row.actors) || undefined,
    duration: parseDuration(row.duration_secs || row.duration),
    rating: rating(row.rating) || rating(Number(row.rating_5based) * 2),
    backdrop: publicImage(str(backdrops[0] || row.backdrop)),
    image: publicImage(str(row.movie_image || row.cover || row.stream_icon)),
  };
}
export async function loadCatalog(
  source: string,
  kind: MediaKind,
): Promise<Media[]> {
  const prefix =
    kind === "channel" ? "live" : kind === "movie" ? "vod" : "series";
  const [categoryData, itemData] = await Promise.all([
    providerCall(source, `get_${prefix}_categories`),
    providerCall(
      source,
      kind === "series" ? "get_series" : `get_${prefix}_streams`,
    ),
  ]);
  const categories = new Map(
    rows(categoryData).map((c) => [str(c.category_id), str(c.category_name)]),
  );
  if (!Array.isArray(itemData))
    throw new AppError("O catálogo retornado pelo provedor é inválido.", 502);
  const items = new Map<string, Media>();
  for (const row of rows(itemData)) {
    const providerId = str(row.stream_id || row.series_id);
    if (!providerId) continue;
    const title = str(row.name) || "Sem título",
      category = categories.get(str(row.category_id)) || "Sem categoria";
    const id = `${kind}:${providerId}`;
    if (items.has(id)) continue;
    items.set(id, {
      ...metadata(row),
      id,
      providerId,
      kind,
      title,
      category,
      adult:
        isAdult(`${category} ${title}`) ||
        row.is_adult === 1 ||
        row.is_adult === "1",
      streamUrl:
        kind === "series"
          ? undefined
          : streamUrl(
              source,
              kind === "channel" ? "live" : "movie",
              providerId,
              kind === "channel"
                ? "m3u8"
                : str(row.container_extension) || "mp4",
            ),
      tvgId: str(row.epg_channel_id) || undefined,
    });
  }
  return [...items.values()];
}
export async function loadPlaylist(source: string) {
  const { response, url } = await directFetch(source, { timeout: 120000 });
  return parseM3U(await readLimited(response), url);
}
export async function loadDetails(
  source: string,
  kind: string,
  id: string,
): Promise<Partial<Media>> {
  if (!/^\d+$/.test(id)) throw new AppError("Identificador inválido.");
  const data = obj(
    await providerCall(
      source,
      kind === "series" ? "get_series_info" : "get_vod_info",
      { [kind === "series" ? "series_id" : "vod_id"]: id },
    ),
  );
  const info = obj(data.info),
    details = metadata(info);
  if (kind !== "series") return details;
  const episodes: Episode[] = [];
  for (const [season, list] of Object.entries(obj(data.episodes)))
    for (const ep of rows(list)) {
      const episodeId = str(ep.id);
      if (!episodeId) continue;
      const epInfo = obj(ep.info);
      episodes.push({
        id: `ep:${episodeId}`,
        title: str(ep.title) || `Episódio ${str(ep.episode_num)}`,
        season: Number(ep.season) || Number(season) || 1,
        number: Number(ep.episode_num) || episodes.length + 1,
        streamUrl: streamUrl(
          source,
          "series",
          episodeId,
          str(ep.container_extension) || "mp4",
        ),
        duration: parseDuration(epInfo.duration_secs || epInfo.duration),
        description: str(epInfo.plot) || undefined,
        image: publicImage(str(epInfo.movie_image)),
      });
    }
  return {
    ...details,
    episodes: episodes.sort(
      (a, b) => a.season - b.season || a.number - b.number,
    ),
  };
}
function decode(value: unknown): string {
  const raw = str(value);
  if (!raw) return "";
  try {
    if (/^[A-Za-z0-9+/]+={0,2}$/.test(raw) && raw.length % 4 === 0) {
      const decoded = new TextDecoder("utf-8", { fatal: true }).decode(
        Uint8Array.from(atob(raw), (char) => char.charCodeAt(0)),
      );
      if (!decoded.includes("�")) return decoded;
    }
  } catch {}
  return raw;
}
export async function loadEpg(source: string, id: string): Promise<Program[]> {
  if (!/^\d+$/.test(id)) throw new AppError("Identificador inválido.");
  const data = obj(
    await providerCall(source, "get_short_epg", { stream_id: id, limit: "12" }),
  );
  return rows(data.epg_listings)
    .map((row) => ({
      title: decode(row.title),
      description: decode(row.description),
      start: Number(row.start_timestamp) * 1000,
      end: Number(row.stop_timestamp || row.end_timestamp) * 1000,
    }))
    .filter((p) => p.title && p.start > 0 && p.end > p.start);
}
