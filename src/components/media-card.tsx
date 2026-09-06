"use client";
import Link from "@/lib/navigation";
import { Check, Play, Plus, X } from "lucide-react";
import { useLibrary } from "./library-context";
import { Artwork } from "./artwork";
import { WatchedButton } from "./watched-button";
import { categoryLabel, durationLabel } from "@/lib/media";
import type { Media } from "@/types/media";
import type { ContinueEntry } from "@/lib/continue-watching";
export function MediaCard({
  item,
  landscape = false,
  resume = false,
  continuation,
}: {
  item: Media;
  landscape?: boolean;
  resume?: boolean;
  continuation?: ContinueEntry;
}) {
  const { favorites, toggleFavorite, progress, removeFromContinue } =
    useLibrary();
  const saved = continuation ? continuation.progress : progress[item.id],
    fav = favorites.includes(item.id);
  const episode = continuation?.episode;
  const episodeId = episode?.id ?? saved?.episodeId;
  const title = episode
    ? `${item.title} · T${episode.season}:E${episode.number}`
    : item.title;
  const href =
    item.kind === "channel"
      ? `/live?channel=${encodeURIComponent(item.id)}`
      : resume
        ? `/watch/${encodeURIComponent(item.id)}${episodeId ? `?episode=${encodeURIComponent(episodeId)}` : ""}`
        : `/title/${encodeURIComponent(item.id)}`;
  return (
    <article className={`media-card ${landscape ? "landscape" : ""}`}>
      <Link
        href={href}
        className="card-image-link"
        aria-label={`${resume ? "Continuar" : item.kind === "channel" ? "Assistir" : "Ver"} ${title}`}
      >
        <Artwork
          src={
            episode?.image ||
            (landscape ? item.backdrop || item.image : item.image)
          }
          title={item.title}
          kind={item.kind}
        />
        <div className="card-overlay">
          <span className="card-play">
            <Play size={21} fill="currentColor" />
          </span>
        </div>
        {item.kind === "channel" && (
          <span className="live-badge">
            <i /> AO VIVO
          </span>
        )}
        {resume && saved && (
          <span className="card-progress">
            <span
              style={{
                width: `${Math.min(100, (saved.position / saved.duration) * 100)}%`,
              }}
            />
          </span>
        )}
      </Link>
      {resume && (
        <button
          type="button"
          className="remove-progress-button"
          title="Remover de Continue de onde parou"
          aria-label={`Remover ${item.title} de Continue de onde parou`}
          onClick={() => removeFromContinue(item.id)}
        >
          <X size={17} />
        </button>
      )}
      <button
        className={`favorite-button ${fav ? "saved" : ""}`}
        title={fav ? "Remover da minha lista" : "Adicionar à minha lista"}
        aria-label={`${fav ? "Remover" : "Adicionar"} ${item.title} ${fav ? "da" : "à"} minha lista`}
        onClick={() => toggleFavorite(item.id)}
      >
        {fav ? <Check size={17} /> : <Plus size={17} />}
      </button>
      <Link className="card-title" href={href}>
        {title}
      </Link>
      <span className="card-caption">
        {continuation && !saved
          ? "Próximo episódio"
          : resume && saved
            ? `${durationLabel(Math.max(0, saved.duration - saved.position))} restantes`
            : categoryLabel(item.genre?.split(",")[0] || item.category)}
      </span>
      <WatchedButton
        media={item}
        episodeId={resume ? episodeId : undefined}
        compact
      />
    </article>
  );
}
