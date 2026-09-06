import "fake-indexeddb/auto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readState,
  saveState,
  saveField,
  replaceLibrary,
  readDetails,
  saveDetails,
  clearState,
} from "../src/lib/storage";
import type { Library, SavedState, Media } from "../src/types/media";
import { isWatched } from "../src/lib/watched";
import { getContinueEntry } from "../src/lib/continue-watching";

test("catalog refresh preserves concurrent progress, favorites and preferences and invalidates metadata", async () => {
  const library: Library = {
    sourceId: "source-a",
    updatedAt: 1,
    mode: "m3u",
    items: [],
  };
  const state: SavedState = {
    config: { name: "example.com", url: "https://example.com/list.m3u" },
    library,
    favorites: ["movie:1"],
    progress: {},
    preferences: { showAdult: false, autoplayNext: true, volume: 0.4 },
  };
  await saveState(state);
  await saveDetails("source-a:movie:1", { description: "Old metadata" });
  const progress = {
    "movie:1": {
      mediaId: "movie:1",
      position: 127,
      duration: 500,
      updatedAt: 2,
    },
  };
  const newer = { ...library, updatedAt: 3 };
  const watched = {
    "movie:1": { complete: true, episodes: [] },
    "series:1": { complete: false, episodes: ["ep:1"] },
  };
  await Promise.all([
    replaceLibrary(newer),
    saveField("progress", progress),
    saveField("favorites", ["movie:1", "movie:2"]),
    saveField("watched", watched),
  ]);
  const result = await readState();
  assert.deepEqual(result.progress, progress);
  assert.deepEqual(result.watched, watched);
  assert.deepEqual(result.favorites, ["movie:1", "movie:2"]);
  assert.deepEqual(result.preferences, state.preferences);
  assert.deepEqual(result.config, state.config);
  assert.deepEqual(result.library, newer);
  assert.equal(await readDetails("source-a:movie:1"), undefined);

  // A completed download from another tab must never revive a removed library.
  await clearState();
  await assert.rejects(() => replaceLibrary(newer));
  assert.deepEqual(await readState(), {});
  await saveState({ ...state, library: { ...library, sourceId: "source-b" } });
  await assert.rejects(() => replaceLibrary(newer));
  assert.equal((await readState()).library?.sourceId, "source-b");
  assert.equal((await readState()).watched, undefined);
  await clearState();
});

test("refresh retains legacy episode references from M3U and cached Xtream details before clearing them", async () => {
  const media: Media = {
    id: "series:1",
    kind: "series",
    title: "Série",
    category: "Drama",
    adult: false,
    episodes: Array.from({ length: 10 }, (_, index) => ({
      id: `old:${index + 1}`,
      season: 1,
      number: index + 1,
      title: `Episódio ${index + 1}`,
      streamUrl: "https://example.com/episode.mp4",
    })),
  };
  const refreshed: Media = {
    ...media,
    episodes: media.episodes!.map((episode) => ({
      ...episode,
      id: `new:${episode.number}`,
    })),
  };
  for (const mode of ["m3u", "xtream"] as const) {
    const library: Library = {
      sourceId: "source-a",
      updatedAt: 1,
      mode,
      items: [
        { ...media, episodes: mode === "m3u" ? media.episodes : undefined },
      ],
    };
    const watched = {
      [media.id]: {
        complete: false,
        episodes: media.episodes!.slice(0, 8).map((ep) => ep.id),
      },
    };
    await saveState({
      config: { name: "example.com", url: "https://example.com/list.m3u" },
      library,
      watched,
      favorites: [media.id],
      progress: {},
      preferences: { showAdult: false, autoplayNext: true, volume: 1 },
    });
    if (mode === "xtream")
      await saveDetails("source-a:series:1", { episodes: media.episodes });
    const opened = await readState();
    assert.equal(isWatched(opened.watched!, refreshed, "new:1"), true);
    await replaceLibrary({
      ...library,
      updatedAt: 2,
      items: [
        {
          ...refreshed,
          episodes: mode === "m3u" ? refreshed.episodes : undefined,
        },
      ],
    });
    assert.equal(await readDetails("source-a:series:1"), undefined);
    if (mode === "xtream")
      await saveDetails("source-a:series:1", { episodes: refreshed.episodes });
    // Finishing episode 9 and starting 10 must not replace the eight manual marks.
    await saveField("progress", {
      [media.id]: {
        mediaId: media.id,
        episodeId: "new:10",
        position: 30,
        duration: 1000,
        updatedAt: 3,
      },
    });
    const reopened = await readState();
    for (let number = 1; number <= 8; number++)
      assert.equal(
        isWatched(reopened.watched!, refreshed, `new:${number}`),
        true,
      );
    assert.equal(isWatched(reopened.watched!, refreshed, "new:9"), false);
    assert.deepEqual(reopened.favorites, [media.id]);
    assert.equal(
      getContinueEntry(refreshed, undefined, reopened.watched![media.id])
        ?.episode?.id,
      "new:9",
    );
    await clearState();
  }
});
