"use client";
import { useDeferredValue, useMemo } from "react";
import { Search, Film, Bookmark } from "lucide-react";
import { useLibrary } from "@/components/library-context";
import { CategorySelect } from "@/components/category-select";
import { DropdownSelect } from "@/components/dropdown-select";
import { MediaCard } from "@/components/media-card";
import { categoryLabel, searchKey } from "@/lib/media";
import { usePaginatedListFocus } from "@/components/use-remote-navigation";
import { usePageState } from "@/lib/navigation";
import type { MediaKind } from "@/types/media";
export function Catalog({
  kind,
  search = false,
  favoritesOnly = false,
}: {
  kind?: MediaKind;
  search?: boolean;
  favoritesOnly?: boolean;
}) {
  const { library, preferences, favorites } = useLibrary();
  const [view, setView] = usePageState({
    query: "",
    category: "",
    sort: "default",
    filterKind: "",
    limit: 48,
  });
  const { query, category, sort, filterKind, limit } = view;
  const filter = (update: Partial<typeof view>) =>
    setView((current) => ({ ...current, ...update, limit: 48 }));
  const grid = usePaginatedListFocus(limit);
  const deferred = useDeferredValue(query);
  const base = useMemo(
    () =>
      library?.items.filter(
        (m) =>
          (!kind || m.kind === kind) &&
          (preferences.showAdult || !m.adult) &&
          (!favoritesOnly || favorites.includes(m.id)),
      ) ?? [],
    [library, kind, preferences.showAdult, favoritesOnly, favorites],
  );
  const categories = useMemo(
    () =>
      [...new Set(base.map((m) => m.category))].sort((a, b) =>
        a.localeCompare(b, "pt-BR"),
      ),
    [base],
  );
  const results = useMemo(() => {
    const term = searchKey(deferred);
    const filtered = base.filter(
      (m) =>
        (!category || m.category === category) &&
        (!filterKind || m.kind === filterKind) &&
        (!term || searchKey(`${m.title} ${m.category}`).includes(term)),
    );
    if (sort === "az")
      filtered.sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    if (sort === "rating")
      filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    return filtered;
  }, [base, deferred, category, sort, filterKind]);
  const title = search
    ? "Encontre seu próximo play."
    : favoritesOnly
      ? "Sua lista. Seu momento."
      : kind === "series"
        ? "Só mais um episódio."
        : "Histórias que ficam.";
  return (
    <div className="page-container catalog-page">
      <div className="page-eyebrow">
        {search
          ? "BUSCA"
          : favoritesOnly
            ? "MINHA LISTA"
            : kind === "series"
              ? "SÉRIES"
              : "FILMES"}
      </div>
      <h1 className="page-title">{title}</h1>
      <p className="page-description">
        {favoritesOnly
          ? "Tudo o que você guardou para assistir, bem aqui."
          : search
            ? "Busque entre seus filmes, séries e canais."
            : kind === "series"
              ? "Das novas descobertas às suas séries favoritas."
              : "Explore a sua biblioteca e encontre a história de hoje."}
      </p>
      <div className="catalog-toolbar">
        <div className="search-field">
          <Search size={19} />
          <input
            aria-label={search ? "Busca global" : "Buscar no catálogo"}
            autoFocus={search}
            placeholder={
              search ? "Filmes, séries, canais…" : "O que você quer assistir?"
            }
            value={query}
            onChange={(e) => filter({ query: e.target.value })}
          />
          {query && (
            <button
              aria-label="Limpar busca"
              onClick={(event) => {
                event.currentTarget.parentElement
                  ?.querySelector("input")
                  ?.focus();
                filter({ query: "" });
              }}
            >
              ×
            </button>
          )}
        </div>
        <CategorySelect
          categories={categories}
          value={category}
          onChange={(category) => filter({ category })}
          fullLabel={!kind}
        />
        <DropdownSelect
          className="sort-select"
          label="Ordenar conteúdo"
          value={sort}
          onChange={(sort) => filter({ sort })}
          options={[
            { value: "default", label: "Ordem da biblioteca" },
            { value: "az", label: "Título: A–Z" },
            { value: "rating", label: "Avaliação" },
          ]}
        />
      </div>
      {!kind && (
        <div className="filter-pills">
          {[
            ["", "Tudo"],
            ["movie", "Filmes"],
            ["series", "Séries"],
            ["channel", "TV ao vivo"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={filterKind === value ? "active" : ""}
              onClick={() => filter({ filterKind: value })}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="results-heading">
        <span>
          {results.length.toLocaleString("pt-BR")}{" "}
          {results.length === 1 ? "título" : "títulos"}
          {query && ` para “${query}”`}
        </span>
        <span>{category ? categoryLabel(category) : "Sua biblioteca"}</span>
      </div>
      {results.length ? (
        <>
          <div className="media-grid" ref={grid}>
            {results.slice(0, limit).map((item) => (
              <MediaCard key={item.id} item={item} />
            ))}
          </div>
          {limit < results.length && (
            <div className="load-more">
              <button
                className="button secondary"
                onClick={() => setView({ ...view, limit: limit + 48 })}
              >
                Carregar mais títulos
              </button>
              <small>
                {Math.min(limit, results.length)} de{" "}
                {results.length.toLocaleString("pt-BR")}
              </small>
            </div>
          )}
        </>
      ) : (
        <div className="empty-state">
          {favoritesOnly ? <Bookmark size={36} /> : <Film size={36} />}
          <h2>
            {favoritesOnly && !query
              ? "Sua lista começa com um favorito."
              : "Nenhum título por aqui."}
          </h2>
          <p>
            {favoritesOnly && !query
              ? "Toque no + de um filme, série ou canal para guardar aqui."
              : "Tente outro nome ou escolha uma categoria diferente."}
          </p>
          {(query || category) && (
            <button
              className="button secondary"
              onClick={() => {
                filter({ query: "", category: "", filterKind: "" });
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      )}
    </div>
  );
}
