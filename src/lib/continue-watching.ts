import type { Episode, Media, Progress, Watched } from "@/types/media";
import { reconcileWatchedEpisodes } from "./watched";

export interface ContinueEntry {
  media: Media;
  episode?: Episode;
  progress?: Progress;
  updatedAt: number;
}

export function hasContinueActivity(
  progress?: Progress,
  watched?: Watched[string],
) {
  if (watched?.complete) return false;
  if (
    progress?.hiddenFromContinue &&
    progress.updatedAt >= (watched?.updatedAt ?? 0)
  )
    return false;
  return !!(
    watched?.episodes.length ||
    (progress && progress.position > 10 && progress.duration > 0)
  );
}

export function getContinueEntry(
  media: Media,
  progress?: Progress,
  watched?: Watched[string],
): ContinueEntry | undefined {
  if (media.kind === "channel" || !hasContinueActivity(progress, watched))
    return;
  const updatedAt = Math.max(progress?.updatedAt ?? 0, watched?.updatedAt ?? 0);
  const inProgress =
    progress &&
    progress.position > 10 &&
    progress.position < progress.duration * 0.95;
  if (media.kind === "movie")
    return inProgress ? { media, progress, updatedAt } : undefined;

  const episodes = [...(media.episodes ?? [])].sort(
    (a, b) => a.season - b.season || a.number - b.number,
  );
  const seen = new Set(
    watched && reconcileWatchedEpisodes(watched, media).episodes,
  );
  const current = episodes.find(
    (episode) => episode.id === progress?.episodeId,
  );
  if (inProgress && progress.episodeId && !seen.has(progress.episodeId)) {
    // A saved episode can still be resumed if provider metadata is unavailable.
    return { media, episode: current, progress, updatedAt };
  }
  let lastSeen = -1;
  episodes.forEach((episode, index) => {
    if (
      seen.has(episode.id) ||
      (episode.id === progress?.episodeId &&
        progress.duration > 0 &&
        progress.position >= progress.duration * 0.95)
    )
      lastSeen = index;
  });
  const next = lastSeen >= 0 ? episodes[lastSeen + 1] : undefined;
  if (next) return { media, episode: next, updatedAt };
}
