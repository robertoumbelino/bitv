import {
  detectProvider,
  loadCatalog,
  loadDetails,
  loadEpg,
  loadPlaylist,
  xtreamConfig,
} from "./provider";
import {
  AppError,
  directFetch,
  playableUrl,
  readLimited,
  validateUrl,
} from "./direct-fetch";
import { parseXmltv } from "./epg/xmltv";
import type { MediaKind } from "@/types/media";
let currentSource = "";
const epgCache = new Map<string, { expires: number; text: Promise<string> }>();
export function setSource(url: string) {
  if (currentSource !== url) epgCache.clear();
  currentSource = url;
}
// Keeps the UI operations together; requests go directly from the browser to the provider.
export async function api<T>(path: string, data: unknown): Promise<T> {
  const args = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  let result: unknown;
  if (path === "connect") {
    if (typeof args.url !== "string")
      throw new AppError("Informe sua playlist.");
    const url = playableUrl(args.url).href;
    result = {
      mode:
        args.resume === true
          ? xtreamConfig(url)
            ? "xtream"
            : "m3u"
          : await detectProvider(url),
    };
  } else {
    // Shared playback only validates the supplied stream and needs no catalog.
    if (!currentSource && path !== "play")
      throw new AppError("Conecte sua biblioteca para continuar.", 401);
    switch (path) {
      case "library":
        if (args.kind === "m3u") result = await loadPlaylist(currentSource);
        else if (["channel", "movie", "series"].includes(String(args.kind)))
          result = {
            items: await loadCatalog(currentSource, args.kind as MediaKind),
          };
        else throw new AppError("Catálogo inválido.");
        break;
      case "details":
        if (
          typeof args.id !== "string" ||
          !["channel", "movie", "series"].includes(String(args.kind))
        )
          throw new AppError("Conteúdo inválido.");
        result =
          args.kind === "channel"
            ? { programs: await loadEpg(currentSource, args.id) }
            : await loadDetails(currentSource, String(args.kind), args.id);
        break;
      case "play": {
        if (typeof args.url !== "string")
          throw new AppError("Stream inválido.");
        const url = playableUrl(args.url);
        result = { url: url.href, hls: /\.m3u8$/i.test(url.pathname) };
        break;
      }
      case "epg": {
        if (typeof args.url !== "string" || typeof args.channelId !== "string")
          throw new AppError("Programação inválida.");
        const url = validateUrl(args.url).href;
        let entry = epgCache.get(url);
        if (!entry || entry.expires < Date.now()) {
          const text = directFetch(url).then(({ response }) =>
            readLimited(response, 32 * 1024 * 1024),
          );
          entry = { text, expires: Date.now() + 300000 };
          if (epgCache.size >= 2)
            epgCache.delete(epgCache.keys().next().value!);
          epgCache.set(url, entry);
          text.catch(() => {
            if (epgCache.get(url)?.text === text) epgCache.delete(url);
          });
        }
        result = { programs: parseXmltv(await entry.text, args.channelId) };
        break;
      }
      default:
        throw new AppError("Operação desconhecida.");
    }
  }
  return result as T;
}
