"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { api, setSource } from "@/lib/client-api";
import {
  CORE_PLAY_HOST,
  normalizeSourceConfig,
  sourceIdentity,
  sourceUrl,
} from "@/lib/connection";
import { loadCatalog } from "@/lib/client-library";
import { LIBRARY_REFRESH_INTERVAL, startLibrarySync } from "@/lib/library-sync";
import * as storage from "@/lib/storage";
import {
  markWatched as markWatchedState,
  toggleWatched as toggleWatchedState,
} from "@/lib/watched";
import type {
  Library,
  Media,
  Preferences,
  Progress,
  SourceConfig,
  Watched,
} from "@/types/media";
interface LibraryContextValue {
  library: Library | null;
  config: SourceConfig | null;
  favorites: string[];
  progress: Record<string, Progress>;
  watched: Watched;
  preferences: Preferences;
  ready: boolean;
  loading: string;
  error: string;
  syncError: string;
  notice: string;
  index: Map<string, Media>;
  connect: (source: SourceConfig | string) => Promise<void>;
  refresh: () => Promise<void>;
  clear: () => Promise<void>;
  toggleFavorite: (id: string) => void;
  saveProgress: (progress: Progress) => void;
  removeFromContinue: (id: string) => void;
  toggleWatched: (media: Media, episodeId?: string) => void;
  markWatched: (media: Media, episodeId?: string) => void;
  setPreferences: (prefs: Preferences) => void;
  notify: (message: string) => void;
  getDetails: (media: Media) => Promise<Media>;
  clearNotice: () => void;
}
const Context = createContext<LibraryContextValue | null>(null);
const defaults: Preferences = {
  showAdult: false,
  autoplayNext: true,
  volume: 1,
};
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [library, setLibrary] = useState<Library | null>(null),
    [config, setConfig] = useState<SourceConfig | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]),
    [progress, setProgress] = useState<Record<string, Progress>>({}),
    [watched, setWatched] = useState<Watched>({}),
    [preferences, updatePreferences] = useState(defaults);
  const [ready, setReady] = useState(false),
    [loading, setLoading] = useState(""),
    [error, setError] = useState(""),
    [syncError, setSyncError] = useState(""),
    [notice, notify] = useState("");
  const details = useRef(new Map<string, Promise<Media>>());
  const operation = useRef(false);
  const progressRef = useRef(progress);
  const watchedRef = useRef(watched);
  const favoritesRef = useRef(favorites);
  const preferencesRef = useRef(preferences);
  favoritesRef.current = favorites;
  preferencesRef.current = preferences;
  const clearNotice = useCallback(() => notify(""), []);
  useEffect(() => {
    let active = true;
    storage
      .readState()
      .then((state) => {
        if (!active) return;
        if (state.config && state.library) {
          setConfig(state.config);
          setSource(sourceUrl(state.config));
          setLibrary(state.library);
        }
        setFavorites(state.favorites ?? []);
        setProgress(state.progress ?? {});
        progressRef.current = state.progress ?? {};
        setWatched(state.watched ?? {});
        watchedRef.current = state.watched ?? {};
        updatePreferences({ ...defaults, ...state.preferences });
      })
      .catch(() => {
        if (active)
          notify("O armazenamento local não está disponível neste navegador.");
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const index = useMemo(
    () => new Map(library?.items.map((item) => [item.id, item]) ?? []),
    [library],
  );
  const connect = useCallback(
    async (source: SourceConfig | string) => {
      if (operation.current)
        throw new Error("Uma atualização já está em andamento.");
      operation.current = true;
      setLoading("Conectando à sua biblioteca…");
      setError("");
      setSyncError("");
      try {
        const nextConfig = normalizeSourceConfig(source);
        const clean = sourceUrl(nextConfig);
        const response = await api<{ mode: Library["mode"] }>("connect", {
          url: clean,
        });
        setSource(clean);
        setLoading("Organizando canais, filmes e séries…");
        const { items, epgUrl } = await loadCatalog(response.mode);
        if (!items.length)
          throw new Error("Nenhum conteúdo foi encontrado nesta playlist.");
        const same =
          !!library &&
          !!config &&
          sourceIdentity(config) === sourceIdentity(nextConfig);
        const sourceId = same ? library!.sourceId : sourceIdentity(nextConfig);
        const nextLibrary: Library = {
          items,
          updatedAt: Date.now(),
          sourceId,
          mode: response.mode,
          epgUrl,
          ...(nextConfig.provider === "core-play" && {
            providerOrigin: CORE_PLAY_HOST,
          }),
        };
        const nextFavorites = same ? favoritesRef.current : [],
          nextProgress = same ? progressRef.current : {};
        setLoading("Salvando sua biblioteca neste navegador…");
        if (same) await storage.replaceLibrary(nextLibrary, nextConfig);
        else
          await storage.saveState({
            library: nextLibrary,
            config: nextConfig,
            favorites: nextFavorites,
            progress: nextProgress,
            watched: {},
            preferences: preferencesRef.current,
          });
        setConfig(nextConfig);
        setLibrary(nextLibrary);
        if (!same) {
          setFavorites(nextFavorites);
          setProgress(nextProgress);
          progressRef.current = nextProgress;
          setWatched({});
          watchedRef.current = {};
        }
        details.current.clear();
        notify(
          same
            ? "Biblioteca atualizada."
            : "Sua biblioteca está pronta. Bom filme!",
        );
      } catch (e) {
        const message =
          e instanceof Error
            ? e.message
            : "Não foi possível importar a playlist.";
        setError(message);
        if (config) {
          setSource(sourceUrl(config));
          await api("connect", { url: sourceUrl(config), resume: true }).catch(
            () => {},
          );
        }
        throw new Error(message);
      } finally {
        operation.current = false;
        setLoading("");
      }
    },
    [library?.sourceId, config],
  );
  const refresh = useCallback(
    async (background = false) => {
      if (!library || !config) return;
      if (operation.current)
        throw new Error("Uma atualização já está em andamento.");
      operation.current = true;
      setLoading(
        background
          ? "Atualizando sua biblioteca em segundo plano…"
          : "Atualizando sua biblioteca…",
      );
      setSyncError("");
      if (!background) setError("");
      try {
        const update = async () => {
          const stored = (await storage.readState()).library;
          if (stored?.sourceId !== library.sourceId)
            throw new Error(
              "A biblioteca foi alterada em outra aba. Reabra o Bitv.",
            );
          // A different tab may already have refreshed this shared library.
          if (
            background &&
            Date.now() < stored.updatedAt + LIBRARY_REFRESH_INTERVAL
          ) {
            if (stored.updatedAt > library.updatedAt) {
              details.current.clear();
              setLibrary(stored);
            }
            return;
          }
          const { items, epgUrl } = await loadCatalog(library.mode);
          if (!items.length)
            throw new Error("Nenhum conteúdo foi encontrado nesta playlist.");
          const next = { ...library, items, epgUrl, updatedAt: Date.now() };
          await storage.replaceLibrary(next);
          details.current.clear();
          setLibrary(next);
          if (!background) notify("Biblioteca atualizada.");
        };
        if (navigator.locks) {
          await navigator.locks.request(
            "bitv-library-refresh",
            { ifAvailable: background },
            async (lock) => {
              if (lock) await update();
            },
          );
        } else await update();
      } catch (e) {
        const message =
          e instanceof Error
            ? e.message
            : "Não foi possível atualizar a biblioteca.";
        if (background)
          setSyncError(
            "Não foi possível atualizar agora. Sua biblioteca foi mantida; tentaremos novamente em 15 minutos.",
          );
        else setError(message);
        throw new Error(message);
      } finally {
        operation.current = false;
        setLoading("");
      }
    },
    [library, config],
  );
  const syncSnapshot = useRef({ library, refresh });
  syncSnapshot.current = { library, refresh };
  useEffect(() => {
    if (!ready || !config || !library) return;
    const sync = startLibrarySync({
      snapshot: () => ({
        sourceId: syncSnapshot.current.library?.sourceId,
        updatedAt: syncSnapshot.current.library?.updatedAt,
        busy: operation.current,
        online: navigator.onLine,
      }),
      refresh: () => syncSnapshot.current.refresh(true),
    });
    const check = () => {
      void sync.check();
    };
    const visible = () => {
      if (document.visibilityState === "visible") check();
    };
    window.addEventListener("online", check);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", visible);
    return () => {
      sync.stop();
      window.removeEventListener("online", check);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [ready, config, library?.sourceId]);
  const toggleFavorite = useCallback((id: string) => {
    setFavorites((current) => {
      const value = current.includes(id)
        ? current.filter((x) => x !== id)
        : [...current, id];
      void storage
        .saveField("favorites", value)
        .catch(() => notify("Não foi possível salvar sua lista."));
      return value;
    });
  }, []);
  const saveProgress = useCallback((item: Progress) => {
    if (
      !Number.isFinite(item.position) ||
      !Number.isFinite(item.duration) ||
      item.duration <= 0
    )
      return;
    const next = { ...progressRef.current, [item.mediaId]: item };
    const recent = Object.fromEntries(
      Object.entries(next)
        .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
        .slice(0, 500),
    );
    progressRef.current = recent;
    setProgress(recent);
    void storage
      .saveField("progress", recent)
      .catch(() => notify("Não foi possível salvar o progresso."));
  }, []);
  const removeFromContinue = useCallback((id: string) => {
    // A manually watched series can have a next episode without playback progress.
    const saved = progressRef.current[id] ?? {
      mediaId: id,
      position: 0,
      duration: 0,
      updatedAt: 0,
    };
    const next = {
      ...progressRef.current,
      [id]: { ...saved, hiddenFromContinue: true, updatedAt: Date.now() },
    };
    progressRef.current = next;
    setProgress(next);
    void storage
      .saveField("progress", next)
      .catch(() => notify("Não foi possível salvar a remoção da lista."));
  }, []);
  const toggleWatched = useCallback((media: Media, episodeId?: string) => {
    const next = toggleWatchedState(watchedRef.current, media, episodeId);
    if (next[media.id])
      next[media.id] = { ...next[media.id], updatedAt: Date.now() };
    watchedRef.current = next;
    setWatched(next);
    void storage
      .saveField("watched", next)
      .catch(() => notify("Não foi possível salvar a marcação de visto."));
  }, []);
  const markWatched = useCallback((media: Media, episodeId?: string) => {
    const next = markWatchedState(watchedRef.current, media, episodeId);
    if (next === watchedRef.current) return;
    if (next[media.id])
      next[media.id] = { ...next[media.id], updatedAt: Date.now() };
    watchedRef.current = next;
    setWatched(next);
    void storage
      .saveField("watched", next)
      .catch(() => notify("Não foi possível salvar a marcação de visto."));
  }, []);
  const setPreferences = useCallback((value: Preferences) => {
    updatePreferences(value);
    void storage
      .saveField("preferences", value)
      .catch(() => notify("Não foi possível salvar as preferências."));
  }, []);
  const getDetails = useCallback(
    async (media: Media) => {
      if (
        library?.mode !== "xtream" ||
        !media.providerId ||
        media.kind === "channel"
      )
        return media;
      const key = `${library.sourceId}:${media.id}`;
      let pending = details.current.get(key);
      if (!pending) {
        pending = (async () => {
          const cached = await storage.readDetails(key).catch(() => undefined);
          const result =
            cached ??
            (await api<Partial<Media>>("details", {
              id: media.providerId,
              kind: media.kind,
            }));
          if (!cached) void storage.saveDetails(key, result).catch(() => {});
          return {
            ...media,
            ...Object.fromEntries(
              Object.entries(result).filter(
                ([, v]) => v !== undefined && v !== "",
              ),
            ),
          };
        })();
        details.current.set(key, pending);
        pending.catch(() => details.current.delete(key));
      }
      return pending;
    },
    [library?.sourceId, library?.mode],
  );
  async function clear() {
    if (operation.current) throw new Error("Aguarde a atualização terminar.");
    operation.current = true;
    try {
      await storage.clearState();

      setSource("");
      setLibrary(null);
      setConfig(null);
      setFavorites([]);
      setProgress({});
      progressRef.current = {};
      setWatched({});
      watchedRef.current = {};
      details.current.clear();
      updatePreferences(defaults);
      setError("");
      setSyncError("");
    } finally {
      operation.current = false;
    }
  }
  return (
    <Context.Provider
      value={{
        library,
        config,
        favorites,
        progress,
        watched,
        preferences,
        ready,
        loading,
        error,
        syncError,
        notice,
        index,
        connect,
        refresh: () => refresh(),
        clear,
        toggleFavorite,
        saveProgress,
        removeFromContinue,
        toggleWatched,
        markWatched,
        setPreferences,
        notify,
        getDetails,
        clearNotice,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useOptionalLibrary() {
  return useContext(Context);
}
export function useLibrary() {
  const value = useOptionalLibrary();
  if (!value) throw new Error("LibraryProvider is required");
  return value;
}
export function useDetails(media?: Media) {
  const { getDetails } = useLibrary();
  const [value, setValue] = useState(media),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(!!media);
  useEffect(() => {
    let active = true;
    setValue(media);
    setError("");
    if (media) {
      setLoading(true);
      getDetails(media)
        .then((result) => {
          if (active) setValue(result);
        })
        .catch((e) => {
          if (active) setError(e.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [media, getDetails]);
  return { media: value, error, loading };
}
