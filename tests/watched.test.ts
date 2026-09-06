import { test } from "node:test";
import assert from "node:assert/strict";
import { isWatched, toggleWatched } from "../src/lib/watched";
import type { Media } from "../src/types/media";

const movie: Media = {
  id: "movie:1",
  title: "Filme",
  kind: "movie",
  category: "Drama",
  adult: false,
};
const series: Media = {
  ...movie,
  id: "series:1",
  kind: "series",
  episodes: [1, 2].map((number) => ({
    id: `ep:${number}`,
    number,
    season: number,
    title: `Episódio ${number}`,
    streamUrl: "https://example.com/video.mp4",
  })),
};

test("movies can be marked and unmarked without affecting other titles", () => {
  const initial = { other: { complete: true, episodes: [] } };
  const marked = toggleWatched(initial, movie);
  assert.equal(isWatched(marked, movie.id), true);
  assert.equal(isWatched(initial, movie.id), false);
  assert.deepEqual(toggleWatched(marked, movie), initial);
});

test("series becomes watched only after every episode across seasons is marked", () => {
  const first = toggleWatched({}, series, "ep:1");
  assert.equal(isWatched(first, series.id, "ep:1"), true);
  assert.equal(isWatched(first, series.id, "ep:2"), false);
  assert.equal(isWatched(first, series.id), false);
  const complete = toggleWatched(first, series, "ep:2");
  assert.equal(isWatched(complete, series.id), true);
  const partial = toggleWatched(complete, series, "ep:1");
  assert.equal(isWatched(partial, series.id), false);
  assert.equal(isWatched(partial, series.id, "ep:1"), false);
  assert.equal(isWatched(partial, series.id, "ep:2"), true);
});

test("marking a series from the catalog applies to episodes loaded later", () => {
  const marked = toggleWatched({}, { ...series, episodes: undefined });
  assert.equal(isWatched(marked, series.id, "ep:1"), true);
  const partial = toggleWatched(marked, series, "ep:1");
  assert.equal(isWatched(partial, series.id, "ep:1"), false);
  assert.equal(isWatched(partial, series.id, "ep:2"), true);
  assert.deepEqual(toggleWatched(marked, series), {});
});

test("episode IDs are scoped to their series and live channels are excluded", () => {
  const marked = toggleWatched({}, series, "ep:1");
  assert.equal(isWatched(marked, "series:2", "ep:1"), false);
  assert.equal(toggleWatched(marked, { ...movie, kind: "channel" }), marked);
});
