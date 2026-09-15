import { test } from "node:test";
import assert from "node:assert/strict";
import { isWatched, markWatched, toggleWatched } from "../src/lib/watched";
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
  assert.equal(isWatched(marked, movie), true);
  assert.equal(isWatched(initial, movie), false);
  assert.deepEqual(toggleWatched(marked, movie), initial);
});

test("series becomes watched only after every episode across seasons is marked", () => {
  const first = toggleWatched({}, series, "ep:1");
  assert.equal(isWatched(first, series, "ep:1"), true);
  assert.equal(isWatched(first, series, "ep:2"), false);
  assert.equal(isWatched(first, series), false);
  const complete = toggleWatched(first, series, "ep:2");
  assert.equal(isWatched(complete, series), true);
  const partial = toggleWatched(complete, series, "ep:1");
  assert.equal(isWatched(partial, series), false);
  assert.equal(isWatched(partial, series, "ep:1"), false);
  assert.equal(isWatched(partial, series, "ep:2"), true);
});

test("marking an episode is idempotent when advancing to the next one", () => {
  const marked = markWatched({}, series, "ep:1");
  assert.equal(isWatched(marked, series, "ep:1"), true);
  assert.equal(markWatched(marked, series, "ep:1"), marked);
  assert.equal(
    isWatched(markWatched(marked, series, "ep:1"), series, "ep:1"),
    true,
  );
});

test("marking a series from the catalog applies to episodes loaded later", () => {
  const marked = toggleWatched({}, { ...series, episodes: undefined });
  assert.equal(isWatched(marked, series, "ep:1"), true);
  const partial = toggleWatched(marked, series, "ep:1");
  assert.equal(isWatched(partial, series, "ep:1"), false);
  assert.equal(isWatched(partial, series, "ep:2"), true);
  assert.deepEqual(toggleWatched(marked, series), {});
});

test("episode IDs are scoped to their series and live channels are excluded", () => {
  const marked = toggleWatched({}, series, "ep:1");
  assert.equal(isWatched(marked, { ...series, id: "series:2" }, "ep:1"), false);
  assert.equal(toggleWatched(marked, { ...movie, kind: "channel" }), marked);
});

test("marks survive changed IDs, can be unmarked, and stay scoped to a season and series", () => {
  const marked = toggleWatched({}, series, "ep:1");
  const refreshed = {
    ...series,
    episodes: series.episodes!.map((episode) => ({
      ...episode,
      id: `new:${episode.id}`,
    })),
  };
  assert.equal(isWatched(marked, refreshed, "new:ep:1"), true);
  assert.equal(isWatched(marked, refreshed, "new:ep:2"), false);
  assert.equal(
    isWatched(marked, { ...refreshed, id: "series:2" }, "new:ep:1"),
    false,
  );
  const unmarked = toggleWatched(marked, refreshed, "new:ep:1");
  assert.equal(isWatched(unmarked, series, "ep:1"), false);
  assert.equal(isWatched(unmarked, refreshed, "new:ep:1"), false);
  assert.equal(
    isWatched(toggleWatched(unmarked, refreshed, "new:ep:1"), series, "ep:1"),
    true,
  );
});

test("ambiguous episode numbers and legacy marks without metadata never guess new IDs", () => {
  const marked = toggleWatched({}, series, "ep:1");
  const ambiguous = {
    ...series,
    episodes: ["version-a", "version-b"].map((id) => ({
      ...series.episodes![0],
      id,
    })),
  };
  assert.equal(isWatched(marked, ambiguous, "version-a"), false);
  assert.equal(isWatched(marked, ambiguous, "version-b"), false);
  const legacy = { [series.id]: { complete: false, episodes: ["unknown-id"] } };
  assert.equal(isWatched(legacy, series, "ep:1"), false);
  assert.equal(isWatched(legacy, series, "ep:2"), false);
});
