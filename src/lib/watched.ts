import type { Media, Watched } from "@/types/media";

export function isWatched(
  watched: Watched,
  mediaId: string,
  episodeId?: string,
) {
  const status = watched[mediaId];
  return !!(
    status?.complete ||
    (episodeId && status?.episodes.includes(episodeId))
  );
}

export function toggleWatched(
  watched: Watched,
  media: Media,
  episodeId?: string,
): Watched {
  if (media.kind === "channel") return watched;
  const next = { ...watched };
  const seen = isWatched(watched, media.id, episodeId);
  if (!episodeId) {
    if (seen) delete next[media.id];
    else
      next[media.id] = {
        complete: true,
        episodes: media.episodes?.map((episode) => episode.id) ?? [],
      };
    return next;
  }
  const available = media.episodes?.map((episode) => episode.id) ?? [];
  const previous = watched[media.id];
  const episodes = new Set(previous?.complete ? available : previous?.episodes);
  if (seen) episodes.delete(episodeId);
  else episodes.add(episodeId);
  if (!episodes.size) delete next[media.id];
  else
    next[media.id] = {
      complete:
        available.length > 0 && available.every((id) => episodes.has(id)),
      episodes: [...episodes],
    };
  return next;
}
