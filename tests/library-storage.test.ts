import "fake-indexeddb/auto";
import { openDB } from "idb";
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

test("opening a legacy Core Play library atomically migrates saved playback URLs without losing user data", async () => {
  const episode = {
    id: "ep:9",
    title: "Episode",
    season: 1,
    number: 1,
    streamUrl: "http://cdc22.com/series/user/pass/9.mp4",
  };
  const movie: Media = {
    id: "movie:1",
    kind: "movie",
    title: "Movie",
    category: "Drama",
    adult: false,
    streamUrl: "http://cdc22.com/movie/user/pass/1.mp4",
    image: "https://images.example/poster.jpg",
  };
  const series: Media = {
    id: "series:2",
    kind: "series",
    title: "Series",
    category: "Drama",
    adult: false,
    episodes: [episode],
  };
  const state: SavedState = {
    config: {
      name: "cdc22.com",
      url: "http://cdc22.com/get.php?username=user&password=pass&type=m3u_plus&output=hls",
    },
    library: {
      sourceId: "original-source",
      mode: "xtream",
      updatedAt: 123,
      items: [movie, series],
      epgUrl: "http://cdc22.com/xmltv.php?username=user&password=pass",
    },
    favorites: [movie.id, series.id],
    progress: {
      [series.id]: {
        mediaId: series.id,
        episodeId: episode.id,
        position: 125,
        duration: 1000,
        updatedAt: 120,
      },
    },
    watched: { [movie.id]: { complete: true, episodes: [] } },
    preferences: { showAdult: false, autoplayNext: true, volume: 0.5 },
  };
  await saveState(state);
  await saveDetails("original-source:series:2", { episodes: [episode] });
  const migrated = await readState();
  assert.deepEqual(migrated.config, {
    provider: "core-play",
    name: "Core Play",
    username: "user",
    password: "pass",
  });
  assert.equal(migrated.library!.providerOrigin, "http://aze11.com");
  const database = await openDB("bitv", 1);
  assert.deepEqual(await database.get("state", "config"), migrated.config);
  database.close();
  assert.equal(migrated.library!.sourceId, state.library.sourceId);
  assert.equal(migrated.library!.updatedAt, state.library.updatedAt);
  assert.equal(migrated.library!.items[0].id, movie.id);
  assert.equal(
    migrated.library!.items[0].streamUrl,
    "http://aze11.com/movie/user/pass/1.mp4",
  );
  assert.equal(migrated.library!.items[0].image, movie.image);
  assert.equal(
    migrated.library!.epgUrl,
    "http://aze11.com/xmltv.php?username=user&password=pass",
  );
  const expectedEpisode = {
    ...episode,
    streamUrl: "http://aze11.com/series/user/pass/9.mp4",
  };
  assert.deepEqual(migrated.library!.items[1].episodes, [expectedEpisode]);
  assert.deepEqual(await readDetails("original-source:series:2"), {
    episodes: [expectedEpisode],
  });
  for (const field of [
    "favorites",
    "progress",
    "watched",
    "preferences",
  ] as const)
    assert.deepEqual(migrated[field], state[field]);
  assert.deepEqual(await readState(), migrated);
  await clearState();
});

test("provider accounts migrate cached links from any previous host without URL-only settings", async () => {
  for (const mode of ["xtream", "m3u"] as const) {
    // This origin is deliberately absent from the legacy host registry.
    const previousOrigin = "http://previous-provider.example:8080";
    const episode = {
      id: "ep:stable",
      title: "Episode",
      season: 1,
      number: 2,
      streamUrl: `${previousOrigin}/series/user/pass/2.mp4`,
    };
    const state: SavedState = {
      config: {
        provider: "core-play",
        name: "Core Play",
        username: "user",
        password: "pass",
      },
      library: {
        sourceId: "stable-account",
        updatedAt: 999,
        mode,
        providerOrigin: previousOrigin,
        epgUrl: `${previousOrigin}/xmltv.php?username=user&password=pass`,
        items: [
          {
            id: "series:stable",
            kind: "series",
            title: "Series",
            category: "Drama",
            adult: false,
            episodes: [episode],
            image: "https://cdn.example/poster.jpg",
          },
        ],
      },
      favorites: ["series:stable"],
      progress: {
        "series:stable": {
          mediaId: "series:stable",
          episodeId: episode.id,
          position: 100,
          duration: 1000,
          updatedAt: 900,
        },
      },
      watched: {
        "series:stable": {
          complete: false,
          episodes: [episode.id],
          episodePositions: { [episode.id]: "1:2" },
        },
      },
      preferences: { showAdult: false, autoplayNext: true, volume: 0.7 },
    };
    await saveState(state);
    await saveDetails("stable-account:series:stable", { episodes: [episode] });
    const migrated = await readState();
    assert.deepEqual(migrated.config, state.config);
    assert.equal(migrated.library!.providerOrigin, "http://aze11.com");
    assert.equal(migrated.library!.sourceId, state.library.sourceId);
    assert.equal(
      migrated.library!.items[0].image,
      state.library.items[0].image,
    );
    assert.equal(
      migrated.library!.epgUrl,
      "http://aze11.com/xmltv.php?username=user&password=pass",
    );
    const expectedEpisode = {
      ...episode,
      streamUrl: "http://aze11.com/series/user/pass/2.mp4",
    };
    assert.deepEqual(migrated.library!.items[0].episodes, [expectedEpisode]);
    assert.deepEqual(await readDetails("stable-account:series:stable"), {
      episodes: [expectedEpisode],
    });
    for (const field of [
      "favorites",
      "progress",
      "watched",
      "preferences",
    ] as const)
      assert.deepEqual(migrated[field], state[field]);
    assert.deepEqual(await readState(), migrated);
    await clearState();
  }
});
