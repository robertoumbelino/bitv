"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "@/lib/navigation";
import {
  Check,
  ChevronDown,
  Heart,
  LoaderCircle,
  Radio,
  Search,
} from "lucide-react";
import { useLibrary } from "@/components/library-context";
import { Player } from "@/components/player";
import { Artwork } from "@/components/artwork";
import { categoryLabel, searchKey } from "@/lib/media";
import { api } from "@/lib/client-api";
import type { Program } from "@/types/media";
export function Live() {
  const { library, preferences, favorites, toggleFavorite } = useLibrary(),
    params = useSearchParams(),
    router = useRouter();
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [onlyFavorites, setOnlyFavorites] = useState(false),
    [limit, setLimit] = useState(60);
  const [programs, setPrograms] = useState<Program[]>([]),
    [epgLoading, setEpgLoading] = useState(false),
    [epgError, setEpgError] = useState(false);
  const deferred = useDeferredValue(query);
  const [now, setNow] = useState(() => Date.now());
  const guideWindow = Math.floor(now / 300000);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const channels = useMemo(
    () =>
      library?.items.filter(
        (m) => m.kind === "channel" && (preferences.showAdult || !m.adult),
      ) ?? [],
    [library, preferences.showAdult],
  );
  const candidate =
    channels.find((c) => c.id === params.get("channel")) || channels[0];
  const selectionKey = `${library?.sourceId}:${params.get("channel")}:${preferences.showAdult}`;
  const [selection, setSelection] = useState({
    key: selectionKey,
    media: candidate,
  });
  if (selection.key !== selectionKey)
    setSelection({ key: selectionKey, media: candidate });
  const current = selection.key === selectionKey ? selection.media : candidate;
  const categories = useMemo(
    () =>
      [...new Set(channels.map((c) => c.category))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [channels],
  );
  const filtered = useMemo(
    () =>
      channels.filter(
        (c) =>
          (!category || c.category === category) &&
          (!onlyFavorites || favorites.includes(c.id)) &&
          searchKey(c.title).includes(searchKey(deferred)),
      ),
    [channels, category, onlyFavorites, favorites, deferred],
  );
  useEffect(() => setLimit(60), [category, deferred, onlyFavorites]);
  useEffect(() => {
    let active = true;
    setPrograms([]);
    setEpgError(false);
    if (
      (current?.providerId && library?.mode === "xtream") ||
      (current?.tvgId && library?.epgUrl)
    ) {
      setEpgLoading(true);
      api<{ programs: Program[] }>(
        library?.mode === "xtream" ? "details" : "epg",
        library?.mode === "xtream"
          ? { id: current.providerId, kind: "channel" }
          : { url: library?.epgUrl, channelId: current.tvgId },
      )
        .then((r) => {
          if (active) setPrograms(r.programs);
        })
        .catch(() => {
          if (active) setEpgError(true);
        })
        .finally(() => {
          if (active) setEpgLoading(false);
        });
    } else setEpgLoading(false);
    return () => {
      active = false;
    };
  }, [
    current?.providerId,
    current?.tvgId,
    library?.mode,
    library?.epgUrl,
    guideWindow,
  ]);
  if (!current)
    return (
      <div className="empty-state">
        <Radio size={36} />
        <h1>Nenhum canal disponível.</h1>
        <p>Sua playlist não tem canais visíveis nas preferências atuais.</p>
      </div>
    );
  const time = (value: number) =>
    new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(value);
  return (
    <div className="page-container live-page">
      <aside className="channel-sidebar">
        <div className="page-eyebrow">SEU MUNDO EM TEMPO REAL</div>
        <h1>
          TV ao vivo<span>.</span>
        </h1>
        <p>Escolha um canal e dê o play.</p>
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Buscar canal"
            placeholder="Buscar canal"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <label className="select-control">
          <select
            aria-label="Categoria de canais"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Todas as categorias</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </label>
        <div className="filter-pills">
          <button
            className={!onlyFavorites ? "active" : ""}
            onClick={() => setOnlyFavorites(false)}
          >
            Todos <span>{channels.length}</span>
          </button>
          <button
            className={onlyFavorites ? "active" : ""}
            onClick={() => setOnlyFavorites(true)}
          >
            <Heart size={14} /> Favoritos
          </button>
        </div>
        <div className="channel-list">
          {filtered.slice(0, limit).map((c) => (
            <div
              className={`channel-row ${current.id === c.id ? "selected" : ""}`}
              key={c.id}
            >
              <button
                className="channel-select"
                onClick={() =>
                  router.replace(`/live?channel=${encodeURIComponent(c.id)}`, {
                    scroll: false,
                  })
                }
                aria-label={`Assistir ${c.title}`}
              >
                <Artwork src={c.image} title={c.title} kind="channel" />
                <span>
                  <strong>{c.title}</strong>
                  <small>{categoryLabel(c.category)}</small>
                </span>
              </button>
              <button
                className={`channel-favorite ${favorites.includes(c.id) ? "saved" : ""}`}
                aria-label={`${favorites.includes(c.id) ? "Remover" : "Favoritar"} ${c.title}`}
                onClick={() => toggleFavorite(c.id)}
              >
                <Heart
                  size={17}
                  fill={favorites.includes(c.id) ? "currentColor" : "none"}
                />
              </button>
            </div>
          ))}
          {limit < filtered.length && (
            <button
              className="channel-load"
              onClick={() => setLimit((n) => n + 60)}
            >
              Mostrar mais canais
            </button>
          )}
          {!filtered.length && (
            <div className="compact-empty">
              Nenhum canal encontrado.
              <button
                onClick={() => {
                  setQuery("");
                  setCategory("");
                  setOnlyFavorites(false);
                }}
              >
                Limpar filtros
              </button>
            </div>
          )}
        </div>
      </aside>
      <section className="live-stage">
        <Player key={current.id} media={current} />
        <div className="current-channel">
          <Artwork src={current.image} title={current.title} kind="channel" />
          <div>
            <span className="live-indicator">
              <i /> AO VIVO
            </span>
            <h2>{current.title}</h2>
            <p>{categoryLabel(current.category)}</p>
          </div>
          <button
            className="button secondary"
            onClick={() => toggleFavorite(current.id)}
          >
            {favorites.includes(current.id) ? (
              <Check size={17} />
            ) : (
              <Heart size={17} />
            )}
            <span>
              {favorites.includes(current.id) ? "Favoritado" : "Favoritar"}
            </span>
          </button>
        </div>
        <section className="epg">
          <div className="section-heading">
            <h2>Programação</h2>
            <span className="epg-timezone">Horário local</span>
          </div>
          {epgLoading ? (
            <p className="subtle-status">
              <LoaderCircle size={16} className="spin" /> Carregando
              programação…
            </p>
          ) : programs.length ? (
            <div className="epg-grid">
              {programs.map((p, i) => {
                const active = p.start <= now && p.end > now;
                return (
                  <article
                    className={`program-card ${active ? "on-air" : ""}`}
                    key={`${p.start}:${i}`}
                  >
                    <span>
                      {active ? "AGORA · " : ""}
                      {time(p.start)} — {time(p.end)}
                    </span>
                    <h3>{p.title}</h3>
                    {p.description && <p>{p.description}</p>}
                    {active && (
                      <div className="program-progress">
                        <span
                          style={{
                            width: `${Math.min(100, ((now - p.start) / (p.end - p.start)) * 100)}%`,
                          }}
                        />
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="epg-empty">
              <Radio size={20} />
              <p>
                {epgError
                  ? "A programação está indisponível no momento."
                  : "O provedor não disponibilizou a programação deste canal."}
              </p>
            </div>
          )}
        </section>
      </section>
    </div>
  );
}
