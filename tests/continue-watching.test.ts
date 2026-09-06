import { test } from "node:test";
import assert from "node:assert/strict";
import { getContinueEntry } from "../src/lib/continue-watching";
import { toggleWatched } from "../src/lib/watched";
import type { Media, Progress, Watched } from "../src/types/media";

const series: Media = {
  id: "series:1",
  kind: "series",
  title: "Silo",
  category: "Drama",
  adult: false,
  episodes: Array.from({ length: 12 }, (_, index) => ({
    id: `ep:${index + 1}`,
    title: `Episódio ${index + 1}`,
    season: index < 10 ? 1 : 2,
    number: index < 10 ? index + 1 : index - 9,
    streamUrl: "https://example.com/video.mp4",
  })).reverse(),
};
const throughEight = {
  complete: false,
  episodes: Array.from({ length: 8 }, (_, i) => `ep:${i + 1}`),
  updatedAt: 20,
};
const progress: Progress = {
  mediaId: series.id,
  episodeId: "ep:9",
  position: 120,
  duration: 1000,
  updatedAt: 30,
};

test("provider episode ID changes preserve eight watched episodes and the episode 9 suggestion", () => {
  let watched: Watched = {};
  for (let number = 1; number <= 8; number++)
    watched = toggleWatched(watched, series, `ep:${number}`);
  const refreshed = {
    ...series,
    episodes: series.episodes!.map((episode) => ({
      ...episode,
      id: `new:${episode.id}`,
      streamUrl: `${episode.streamUrl}?token=renewed`,
    })),
  };
  assert.equal(
    getContinueEntry(refreshed, undefined, watched[series.id])?.episode?.id,
    "new:ep:9",
  );
});

test("manually watched episodes suggest episode 9 without ever playing it", () => {
  const entry = getContinueEntry(series, undefined, throughEight);
  assert.equal(entry?.episode?.id, "ep:9");
  assert.equal(entry?.progress, undefined);
  assert.equal(entry?.updatedAt, 20);
});

test("an unfinished episode takes priority and preserves its playback position", () => {
  const entry = getContinueEntry(series, progress, throughEight);
  assert.equal(entry?.episode?.id, "ep:9");
  assert.equal(entry?.progress?.position, 120);
});

test("a completed playback advances without needing manual watched marks", () => {
  const entry = getContinueEntry(series, {
    ...progress,
    episodeId: "ep:8",
    position: 1000,
  });
  assert.equal(entry?.episode?.id, "ep:9");
  assert.equal(entry?.progress, undefined);
});

test("marking the saved episode as watched advances even if saved progress is unfinished", () => {
  const entry = getContinueEntry(
    series,
    { ...progress, episodeId: "ep:8" },
    throughEight,
  );
  assert.equal(entry?.episode?.id, "ep:9");
  assert.equal(entry?.progress, undefined);
});

test("the next episode crosses season boundaries and stops after the last available episode", () => {
  assert.equal(
    getContinueEntry(series, { ...progress, episodeId: "ep:10", position: 980 })
      ?.episode?.season,
    2,
  );
  assert.equal(
    getContinueEntry(series, {
      ...progress,
      episodeId: "ep:12",
      position: 1000,
    }),
    undefined,
  );
  assert.equal(
    getContinueEntry(series, progress, { ...throughEight, complete: true }),
    undefined,
  );
});

test("dismissed suggestions remain hidden until new playback or watched activity", () => {
  const hidden = {
    mediaId: series.id,
    position: 0,
    duration: 0,
    updatedAt: 30,
    hiddenFromContinue: true,
  };
  assert.equal(getContinueEntry(series, hidden, throughEight), undefined);
  assert.equal(
    getContinueEntry(series, hidden, { ...throughEight, updatedAt: 40 })
      ?.episode?.id,
    "ep:9",
  );
  assert.equal(
    getContinueEntry(series, progress, throughEight)?.episode?.id,
    "ep:9",
  );
});

test("unknown provider episode IDs do not cause a guessed next episode", () => {
  assert.equal(
    getContinueEntry(series, undefined, {
      complete: false,
      episodes: ["removed-episode"],
    }),
    undefined,
  );
  const missing = getContinueEntry(
    { ...series, episodes: undefined },
    progress,
  );
  assert.equal(missing?.episode, undefined);
  assert.equal(missing?.progress?.episodeId, "ep:9");
});

test("unstarted series stay out of the rail and movies retain their existing resume rules", () => {
  assert.equal(getContinueEntry(series), undefined);
  const movie: Media = { ...series, kind: "movie", episodes: undefined };
  assert.equal(getContinueEntry(movie, progress)?.progress?.position, 120);
  assert.equal(
    getContinueEntry(movie, { ...progress, position: 1000 }),
    undefined,
  );
  assert.equal(
    getContinueEntry({ ...series, kind: "channel" }, progress),
    undefined,
  );
});
