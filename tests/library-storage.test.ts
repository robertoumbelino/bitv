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
import type { Library, SavedState } from "../src/types/media";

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
