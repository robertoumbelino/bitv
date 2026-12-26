"use client";
import Link, { usePageState } from "@/lib/navigation";
import { ArrowLeft, Check, Play, Plus, LoaderCircle } from "lucide-react";
import { useDetails, useLibrary } from "@/components/library-context";
import { Artwork } from "@/components/artwork";
import { DropdownSelect } from "@/components/dropdown-select";
import { MediaRail } from "@/components/media-rail";
import { WatchedButton } from "@/components/watched-button";
import { categoryLabel, durationLabel } from "@/lib/media";
export function Detail({ id }: { id: string }) {
  const { index, favorites, toggleFavorite, progress, library, preferences } =
    useLibrary();
  const { media, loading, error } = useDetails(index.get(id));
  const [season, setSeason] = usePageState<number | undefined>(undefined);
  if (!media)
    return (
      <div className="empty-state">
        <h1>Esse título não está na biblioteca.</h1>
        <Link className="button primary" href="/">
          Voltar ao início
        </Link>
      </div>
    );
  const seasons = [...new Set(media.episodes?.map((e) => e.season) ?? [])].sort(
      (a, b) => a - b,
    ),
    selected = season ?? seasons[0];
  const fav = favorites.includes(id),
    saved = progress[id];
  const related =
    library?.items
      .filter(
        (m) =>
          m.id !== id &&
          m.kind === media.kind &&
          m.category === media.category &&
          (preferences.showAdult || !m.adult),
      )
      .slice(0, 12) ?? [];
  return (
    <div className="detail-page">
      <section className="detail-hero">
        <div className="hero-art">
          <Artwork
            src={media.backdrop || media.image}
            title={media.title}
            priority
          />
        </div>
        <div className="hero-gradient" />
        <div className="detail-content">
          <Link
            href={media.kind === "series" ? "/series" : "/movies"}
            back
            className="back-link"
          >
            <ArrowLeft size={18} />{" "}
            {media.kind === "series" ? "Séries" : "Filmes"}
          </Link>
          <div className="hero-tags">
            {media.kind === "series" ? "SÉRIE" : "FILME"}
            <span>·</span>
            {categoryLabel(media.genre || media.category)}
          </div>
          <h1>{media.title}</h1>
          <div className="metadata">
            {media.year && <span>{media.year}</span>}
            {media.duration && <span>{durationLabel(media.duration)}</span>}
            {seasons.length > 0 && (
              <span>
                {seasons.length}{" "}
                {seasons.length === 1 ? "temporada" : "temporadas"}
              </span>
            )}
            {media.rating && (
              <span className="rating">★ {media.rating.toFixed(1)}</span>
            )}
          </div>
          {media.description && (
            <p className="detail-description">{media.description}</p>
          )}
          <div className="hero-buttons">
            <Link
              className="button primary"
              href={`/watch/${encodeURIComponent(id)}`}
            >
              <Play size={18} fill="currentColor" />
              {saved && saved.position < saved.duration * 0.95
                ? "Continuar assistindo"
                : "Assistir agora"}
            </Link>
            <button
              className="button secondary"
              onClick={() => toggleFavorite(id)}
            >
              {fav ? <Check size={18} /> : <Plus size={18} />}{" "}
              {fav ? "Na minha lista" : "Minha lista"}
            </button>
            <WatchedButton media={media} />
          </div>
          {media.director && (
            <p className="credit">
              <span>Direção</span> {media.director}
            </p>
          )}
          {media.cast && (
            <p className="credit">
              <span>Elenco</span> {media.cast}
            </p>
          )}
        </div>
      </section>
      <div className="page-container detail-bottom">
        {loading && (
          <p className="subtle-status">
            <LoaderCircle size={16} className="spin" /> Carregando informações…
          </p>
        )}
        {error && (
          <p className="inline-error" role="alert">
            {error} A biblioteca continua disponível.
          </p>
        )}
        {media.kind === "series" && (
          <section className="episodes-section">
            <div className="section-heading">
              <h2>Episódios</h2>
              {seasons.length > 0 && (
                <DropdownSelect
                  className="season-select"
                  label="Temporada"
                  value={selected}
                  onChange={setSeason}
                  options={seasons.map((season) => ({
                    value: season,
                    label: `Temporada ${season}`,
                  }))}
                />
              )}
            </div>
            <div className="episodes-grid">
              {media.episodes
                ?.filter((e) => e.season === selected)
                .map((ep) => (
                  <article key={ep.id} className="episode-card">
                    <Link
                      href={`/watch/${encodeURIComponent(id)}?episode=${encodeURIComponent(ep.id)}`}
                    >
                      <div className="episode-image">
                        <Artwork
                          src={ep.image || media.backdrop || media.image}
                          title={ep.title}
                        />
                        <span className="episode-play">
                          <Play size={22} fill="currentColor" />
                        </span>
                        {saved?.episodeId === ep.id && (
                          <span className="card-progress">
                            <span
                              style={{
                                width: `${(saved.position / saved.duration) * 100}%`,
                              }}
                            />
                          </span>
                        )}
                        {ep.duration && (
                          <span className="episode-duration">
                            {durationLabel(ep.duration)}
                          </span>
                        )}
                      </div>
                      <h3>
                        <span>{ep.number}.</span> {ep.title}
                      </h3>
                      {ep.description && <p>{ep.description}</p>}
                    </Link>
                    <WatchedButton media={media} episodeId={ep.id} compact />
                  </article>
                ))}
            </div>
            {!loading && !media.episodes?.length && (
              <div className="empty-state">
                <h3>Nenhum episódio disponível.</h3>
                <p>
                  O provedor ainda não disponibilizou episódios para esta série.
                </p>
              </div>
            )}
          </section>
        )}
        <MediaRail title="Mais da sua biblioteca" items={related} />
      </div>
    </div>
  );
}
