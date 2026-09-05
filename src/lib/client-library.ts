import { api } from "./client-api";
import type { Library, Media } from "@/types/media";

export async function loadCatalog(mode: Library["mode"]) {
  if (mode === "xtream") {
    const result = await Promise.all(
      (["channel", "movie", "series"] as const).map((kind) =>
        api<{ items: Media[] }>("library", { kind }),
      ),
    );
    return { items: result.flatMap((r) => r.items), epgUrl: undefined };
  }
  return api<{ items: Media[]; epgUrl?: string }>("library", { kind: "m3u" });
}
