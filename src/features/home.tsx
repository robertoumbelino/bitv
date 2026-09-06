"use client";
import Link from "@/lib/navigation";
import { ArrowRight, Play, Plus, Check, Info } from "lucide-react";
import { useMemo } from "react";
import type { Media } from "@/types/media";
import { useDetails, useLibrary } from "@/components/library-context";
import { Artwork } from "@/components/artwork";
import { MediaRail } from "@/components/media-rail";
import { canFeature, categoryLabel, durationLabel } from "@/lib/media";
import { isWatched } from "@/lib/watched";
export function Home() {
  const {
    library,
    preferences,
    progress,
    watched,
    index,
    favorites,
    toggleFavorite,
  } = useLibrary();
  const items = useMemo(
    () => library?.items.filter((m) => preferences.showAdult || !m.adult) ?? [],
    [library, preferences.showAdult],
  );
  const base = useMemo(
    () =>
      items.find((m) => canFeature(m) && !!m.backdrop && !!m.description) ||
      items.find((m) => canFeature(m) && !!m.description) ||
      items.find(canFeature) ||
      items[0],
    [items],
  );
  const { media: featured } = useDetails(base);
  const continued = Object.values(progress)
    .filter(
      (p) =>
        !p.hiddenFromContinue &&
        !isWatched(watched, p.mediaId, p.episodeId) &&
        p.position > 10 &&
        p.position < p.duration * 0.95,
    )
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((p) => index.get(p.mediaId))
    .filter((m): m is Media => !!m && (preferences.showAdult || !m.adult));
  const movies = items.filter((m) => m.kind === "movie"),
    series = items.filter((m) => m.kind === "series"),
    channels = items.filter((m) => m.kind === "channel");
  if (!featured)
    return (
      <div className="empty-state">
        <h1>Seu espaço está pronto.</h1>
        <p>Não há conteúdo visível com as preferências atuais.</p>
        <Link className="button secondary" href="/settings">
          Abrir configurações
        </Link>
      </div>
    );
  const href =
    featured.kind === "channel"
      ? `/live?channel=${encodeURIComponent(featured.id)}`
      : `/watch/${encodeURIComponent(featured.id)}`;
  return (
    <>
      <section className={`hero ${!featured.backdrop ? "poster-hero" : ""}`}>
        <div className="hero-art">
          <Artwork
            src={featured.backdrop || featured.image}
            title={featured.title}
            priority
          />
        </div>
        <div className="hero-gradient" />
        <div className="hero-content">
          <div className="eyebrow">
            <span className="mint-dot" /> DA SUA BIBLIOTECA
          </div>
          <div className="hero-tags">
            {featured.kind === "series"
              ? "SÉRIE"
              : featured.kind === "movie"
                ? "FILME"
                : "AO VIVO"}
            <span>·</span>
            {categoryLabel(featured.genre?.split(",")[0] || featured.category)}
          </div>
          <h1>{featured.title}</h1>
          <div className="metadata">
            {featured.year && <span>{featured.year}</span>}
            {featured.duration && (
              <span>{durationLabel(featured.duration)}</span>
            )}
            {featured.rating && (
              <span className="rating">★ {featured.rating.toFixed(1)}</span>
            )}
          </div>
          {featured.description && (
            <p className="hero-description">{featured.description}</p>
          )}
          <div className="hero-buttons">
            <Link className="button primary" href={href}>
              <Play size={19} fill="currentColor" /> Assistir agora
            </Link>
            <Link
              className="button secondary"
              href={`/title/${encodeURIComponent(featured.id)}`}
            >
              <Info size={19} /> Mais informações
            </Link>
            <button
              className="button square secondary"
              aria-label={
                favorites.includes(featured.id)
                  ? "Remover da minha lista"
                  : "Adicionar à minha lista"
              }
              onClick={() => toggleFavorite(featured.id)}
            >
              {favorites.includes(featured.id) ? (
                <Check size={20} />
              ) : (
                <Plus size={20} />
              )}
            </button>
          </div>
        </div>
        <span className="hero-corner">
          SUA BIBLIOTECA, SEM LIMITAR SUAS ESCOLHAS <ArrowRight size={14} />
        </span>
      </section>
      <div className="home-rails">
        <MediaRail
          title="Continue de onde parou"
          items={continued}
          landscape
          resume
        />
        <MediaRail
          title="Uma boa história começa aqui"
          items={movies}
          href="/movies"
        />
        <MediaRail title="Seu próximo episódio" items={series} href="/series" />
        <MediaRail
          title="Acontecendo agora"
          items={channels}
          href="/live"
          landscape
        />
        {favorites.length > 0 && (
          <MediaRail
            title="Na sua lista"
            items={items.filter((m) => favorites.includes(m.id))}
            href="/favorites"
          />
        )}
      </div>
    </>
  );
}
