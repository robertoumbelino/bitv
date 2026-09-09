import { openDB } from "idb";
import type {
  SavedState,
  Media,
  Library,
  Watched,
  SourceConfig,
} from "@/types/media";
import { reconcileWatchedEpisodes } from "../watched";
import {
  CORE_PLAY_HOST,
  migrateCorePlayUrl,
  normalizeSourceConfig,
} from "../connection";
const db = () =>
  openDB("bitv", 1, {
    upgrade(database) {
      database.createObjectStore("state");
      database.createObjectStore("details");
    },
  });

async function rememberWatchedEpisodes(
  watched: Watched | undefined,
  library: Library | undefined,
  details: (key: string) => Promise<Partial<Media> | undefined>,
) {
  if (!watched || !library) return watched;
  const next = { ...watched };
  const items = new Map(library.items.map((media) => [media.id, media]));
  for (const [id, status] of Object.entries(watched)) {
    const media = items.get(id);
    if (!media || media.kind !== "series") continue;
    const cached = await details(`${library.sourceId}:${id}`);
    next[id] = reconcileWatchedEpisodes(status, {
      ...media,
      episodes: cached?.episodes ?? media.episodes,
    });
  }
  return next;
}

function migrateMedia<T extends Partial<Media>>(
  media: T,
  previousOrigin?: string,
): T {
  return {
    ...media,
    ...(media.streamUrl && {
      streamUrl: migrateCorePlayUrl(media.streamUrl, previousOrigin),
    }),
    ...(media.image && {
      image: migrateCorePlayUrl(media.image, previousOrigin),
    }),
    ...(media.backdrop && {
      backdrop: migrateCorePlayUrl(media.backdrop, previousOrigin),
    }),
    ...(media.episodes && {
      episodes: media.episodes.map((episode) => ({
        ...episode,
        streamUrl: migrateCorePlayUrl(episode.streamUrl, previousOrigin),
        ...(episode.image && {
          image: migrateCorePlayUrl(episode.image, previousOrigin),
        }),
      })),
    }),
  };
}

export async function readState(): Promise<Partial<SavedState>> {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  const entries = await tx.objectStore("state").getAllKeys();
  const values = await tx.objectStore("state").getAll();
  const state: Partial<SavedState> = Object.fromEntries(
    entries.map((key, i) => [String(key), values[i]]),
  );
  if (state.config && state.library) {
    const config = normalizeSourceConfig(state.config);
    if (config.provider === "core-play") {
      const previousOrigin =
        state.library.providerOrigin ??
        (state.config.provider !== "core-play"
          ? new URL(state.config.url).origin
          : undefined);
      const needsMigration =
        state.config.provider !== "core-play" ||
        state.library.providerOrigin !== CORE_PLAY_HOST;
      state.config = config;
      if (needsMigration) {
        state.library = {
          ...state.library,
          providerOrigin: CORE_PLAY_HOST,
          items: state.library.items.map((media) =>
            migrateMedia(media, previousOrigin),
          ),
          ...(state.library.epgUrl && {
            epgUrl: migrateCorePlayUrl(state.library.epgUrl, previousOrigin),
          }),
        };
        await tx.objectStore("state").put(state.config, "config");
        await tx.objectStore("state").put(state.library, "library");
        let cursor = await tx.objectStore("details").openCursor();
        while (cursor) {
          if (String(cursor.key).startsWith(`${state.library.sourceId}:`))
            await cursor.update(migrateMedia(cursor.value, previousOrigin));
          cursor = await cursor.continue();
        }
      }
    }
  }
  if (state.watched)
    state.watched = await rememberWatchedEpisodes(
      state.watched,
      state.library,
      (key) => tx.objectStore("details").get(key),
    );
  await tx.done;
  return state;
}
export async function saveField<K extends keyof SavedState>(
  key: K,
  value: SavedState[K],
) {
  const database = await db();
  await database.put("state", value, key);
}
export async function saveState(state: SavedState) {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  await tx.objectStore("state").clear();
  await tx.objectStore("details").clear();
  for (const [key, value] of Object.entries(state))
    await tx.objectStore("state").put(value, key);
  await tx.done;
}
export async function replaceLibrary(library: Library, config?: SourceConfig) {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  const current: Library | undefined = await tx
    .objectStore("state")
    .get("library");
  // Another tab may have removed or replaced this source during the download.
  if (current?.sourceId !== library.sourceId) {
    await tx.done;
    throw new Error("A biblioteca foi alterada em outra aba. Reabra o Bitv.");
  }
  // Preserve the coordinates of legacy marks before invalidating old metadata.
  const watched = await rememberWatchedEpisodes(
    await tx.objectStore("state").get("watched"),
    current,
    (key) => tx.objectStore("details").get(key),
  );
  if (watched) await tx.objectStore("state").put(watched, "watched");
  await tx.objectStore("state").put(library, "library");
  if (config) await tx.objectStore("state").put(config, "config");
  await tx.objectStore("details").clear();
  await tx.done;
}
export async function clearState() {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  await tx.objectStore("state").clear();
  await tx.objectStore("details").clear();
  await tx.done;
}
export async function readDetails(
  key: string,
): Promise<Partial<Media> | undefined> {
  return (await db()).get("details", key);
}
export async function saveDetails(key: string, media: Partial<Media>) {
  await (await db()).put("details", media, key);
}
