"use client";
import { Check, Eye } from "lucide-react";
import { isWatched } from "@/lib/watched";
import type { Media } from "@/types/media";
import { useLibrary } from "./library-context";

export function WatchedButton({
  media,
  episodeId,
  compact = false,
}: {
  media: Media;
  episodeId?: string;
  compact?: boolean;
}) {
  const { watched, toggleWatched } = useLibrary();
  if (media.kind === "channel") return null;
  const seen = isWatched(watched, media.id, episodeId);
  const title = episodeId
    ? media.episodes?.find((episode) => episode.id === episodeId)?.title ||
      media.title
    : media.title;
  const action = `Marcar ${title} como ${seen ? "não visto" : "visto"}`;
  return (
    <>
      <button
        type="button"
        className={`${compact ? "watched-toggle compact" : "button secondary watched-toggle"}${seen ? " is-watched" : ""}`}
        aria-label={action}
        aria-pressed={seen}
        title={seen ? `Já visto. ${action}` : action}
        onClick={() => toggleWatched(media, episodeId)}
      >
        {seen ? <Check size={16} /> : <Eye size={16} />}
        {!compact && (seen ? "Visto" : "Marcar como visto")}
      </button>
      {compact && seen && <span className="watched-card-status">Já visto</span>}
    </>
  );
}
