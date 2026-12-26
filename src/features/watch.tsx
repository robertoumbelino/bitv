"use client";
import Link from "@/lib/navigation";
import { useState } from "react";
import { useRouter, useSearchParams } from "@/lib/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  List,
  LoaderCircle,
  Plus,
} from "lucide-react";
import { useDetails, useLibrary } from "@/components/library-context";
import { useTogether } from "@/components/use-together";
import { Player } from "@/components/player";
import { WatchedButton } from "@/components/watched-button";
import { durationLabel, nextEpisode } from "@/lib/media";
export function Watch({ id }: { id: string }) {
  const room = useTogether();
  const { index, progress, favorites, toggleFavorite, markWatched } =
      useLibrary(),
    router = useRouter(),
    params = useSearchParams();
  // Keep the current playback source even if a background refresh changes the catalog.
  const [playbackMedia] = useState(() => index.get(id));
  const { media, loading, error } = useDetails(playbackMedia);
  if (!media)
    return (
      <div className="empty-state">
        <h1>Conteúdo não encontrado.</h1>
        <Link href="/" className="button primary">
          Voltar à biblioteca
        </Link>
      </div>
    );
  if (media.kind === "series" && loading)
    return (
      <div className="empty-state">
        <LoaderCircle className="spin" />
        <p>Preparando os episódios…</p>
      </div>
    );
  const requested = params.get("episode"),
    saved = progress[id];
  const episode =
    media.episodes?.find((e) => e.id === (requested || saved?.episodeId)) ||
    media.episodes?.[0];
  const next = episode
    ? nextEpisode(media.episodes ?? [], episode.id)
    : undefined;
  const onNext = next
    ? () => {
        if (episode) markWatched(media, episode.id);
        router.replace(
          `/watch/${encodeURIComponent(id)}?episode=${encodeURIComponent(next.id)}`,
          { scroll: false },
        );
      }
    : undefined;
  if (!media.streamUrl && !episode)
    return (
      <div className="empty-state">
        <h2>O conteúdo não está disponível.</h2>
        <p>
          {error || "Não há episódios ou streams disponíveis neste momento."}
        </p>
        <Link
          className="button secondary"
          href={`/title/${encodeURIComponent(id)}`}
        >
          Voltar aos detalhes
        </Link>
      </div>
    );
  return (
    <div className="page-container watch-page">
      <Link
        back
        className="back-link"
        href={`/title/${encodeURIComponent(id)}`}
      >
        <ArrowLeft size={17} /> Voltar aos detalhes
      </Link>
      <Player
        key={episode?.id || media.id}
        media={media}
        episode={episode}
        onNext={onNext}
        room={room}
      />
      <div className="watch-description">
        <div>
          <div className="page-eyebrow">
            {episode
              ? `TEMPORADA ${episode.season} · EPISÓDIO ${episode.number}`
              : "AGORA ASSISTINDO"}
          </div>
          <h1>{media.title}</h1>
          {episode && <h2>{episode.title}</h2>}
          <div className="metadata">
            {media.genre && <span>{media.genre}</span>}
            {(episode?.duration || media.duration) && (
              <span>{durationLabel(episode?.duration || media.duration)}</span>
            )}
          </div>
        </div>
        <div className="watch-actions">
          <WatchedButton media={media} episodeId={episode?.id} />
          {onNext && (
            <button className="button primary" onClick={onNext}>
              Próximo episódio <ArrowRight size={17} />
            </button>
          )}
          {episode && (
            <Link
              className="button secondary"
              href={`/title/${encodeURIComponent(id)}`}
            >
              <List size={17} /> Episódios
            </Link>
          )}
          <button
            className="button square secondary"
            aria-label="Alternar favorito"
            onClick={() => toggleFavorite(id)}
          >
            {favorites.includes(id) ? <Check size={18} /> : <Plus size={18} />}
          </button>
        </div>
      </div>
      {(episode?.description || media.description) && (
        <p className="watch-synopsis">
          {episode?.description || media.description}
        </p>
      )}
    </div>
  );
}
