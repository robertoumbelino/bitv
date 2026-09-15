import type { Episode, Media, Watched } from "@/types/media";

function episodePosition(episode: Episode) {
  if (
    !Number.isInteger(episode.season) ||
    episode.season < 0 ||
    !Number.isInteger(episode.number) ||
    episode.number < 1
  )
    return;
  return `${episode.season}:${episode.number}`;
}

// Keep provider IDs for compatibility, with a fallback scoped to this series.
// Ambiguous season/episode numbers must never merge different episodes.
export function reconcileWatchedEpisodes(
  status: Watched[string],
  media: Media,
): Watched[string] {
  if (media.kind !== "series" || !media.episodes?.length) return status;
  const byPosition = new Map<string, Episode | undefined>();
  const byId = new Map(media.episodes.map((episode) => [episode.id, episode]));
  for (const episode of media.episodes) {
    const position = episodePosition(episode);
    if (position)
      byPosition.set(position, byPosition.has(position) ? undefined : episode);
  }
  const positions: Record<string, string> = {};
  const episodes = status.episodes.map((id) => {
    const savedPosition = status.episodePositions?.[id];
    const episode = savedPosition
      ? byPosition.get(savedPosition)
      : byId.get(id);
    const position = episode && episodePosition(episode);
    if (episode && position && byPosition.get(position) === episode) {
      positions[episode.id] = position;
      return episode.id;
    }
    if (savedPosition) positions[id] = savedPosition;
    return id;
  });
  if (!Object.keys(positions).length) return status;
  return {
    ...status,
    episodes: [...new Set(episodes)],
    episodePositions: positions,
  };
}

export function isWatched(watched: Watched, media: Media, episodeId?: string) {
  const saved = watched[media.id];
  const status = saved && reconcileWatchedEpisodes(saved, media);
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
  const seen = isWatched(watched, media, episodeId);
  if (!episodeId) {
    if (seen) delete next[media.id];
    else
      next[media.id] = reconcileWatchedEpisodes(
        {
          complete: true,
          episodes: media.episodes?.map((episode) => episode.id) ?? [],
        },
        media,
      );
    return next;
  }
  const available = media.episodes?.map((episode) => episode.id) ?? [];
  const saved = watched[media.id];
  const previous = saved && reconcileWatchedEpisodes(saved, media);
  const episodes = new Set(
    previous?.complete
      ? [...previous.episodes, ...available]
      : previous?.episodes,
  );
  if (seen) episodes.delete(episodeId);
  else episodes.add(episodeId);
  if (!episodes.size) delete next[media.id];
  else
    next[media.id] = reconcileWatchedEpisodes(
      {
        ...previous,
        complete:
          available.length > 0 && available.every((id) => episodes.has(id)),
        episodes: [...episodes],
      },
      media,
    );
  return next;
}

export function markWatched(
  watched: Watched,
  media: Media,
  episodeId?: string,
): Watched {
  return isWatched(watched, media, episodeId)
    ? watched
    : toggleWatched(watched, media, episodeId);
}
