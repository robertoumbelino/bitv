import { test } from "node:test";
import assert from "node:assert/strict";
import { readShare, sharePrefix, shareUrl } from "../src/lib/share";
import type { Media } from "../src/types/media";

const origin = "http://bitv.example";
const movie: Media = {
  id: "movie:42",
  title: "Coração & ação 🎥",
  streamUrl: "https://example.org/movie/demo/secret/42.mp4?sig=a%2Fb+c&x=1#t=3",
  kind: "movie",
  category: "Teste",
  adult: false,
};

test("movie and live links preserve access and title in the fragment alone", () => {
  for (const media of [
    movie,
    {
      ...movie,
      kind: "channel" as const,
      streamUrl: "http://example.org/live/1.m3u8?token=demo",
    },
  ]) {
    const link = new URL(shareUrl(origin + "/watch/id?episode=prev", media));
    assert.equal(link.origin, origin);
    assert.equal(link.pathname, "/");
    assert.equal(link.search, "");
    assert.match(link.hash, /^#share=[A-Za-z0-9_-]+$/);
    const shared = readShare(link.hash);
    assert.equal(shared?.media.kind, media.kind);
    assert.equal(shared?.media.title, media.title);
    assert.equal(shared?.media.streamUrl, media.streamUrl);
    assert.equal(shared?.episode, undefined);
  }
});

test("only the chosen episode is sent, without catalog or extra URLs", () => {
  const episode = {
    id: "ep:2",
    title: "Verão",
    season: 3,
    number: 2,
    streamUrl: "https://example.org/series/demo/secret/2.mp4",
    image: "https://private.example/image",
  };
  const series: Media = {
    ...movie,
    kind: "series",
    image: "https://private.example/cover",
    episodes: [
      { ...episode, id: "ep:1", streamUrl: "https://private.example/1.mp4" },
      episode,
    ],
  };
  const link = new URL(shareUrl(origin, series, episode));
  const payload = Buffer.from(
    link.hash.slice(sharePrefix.length),
    "base64url",
  ).toString();
  assert.doesNotMatch(payload, /private.example|42.mp4|ep:1/);
  const shared = readShare(link.hash);
  assert.equal(shared?.media.kind, "series");
  assert.equal(shared?.episode?.title, episode.title);
  assert.equal(shared?.episode?.season, 3);
  assert.equal(shared?.episode?.number, 2);
  assert.equal(shared?.episode?.streamUrl, episode.streamUrl);
  assert.equal(shareUrl(origin, shared!.media, shared!.episode), link.href);
});

test("malformed links and unsafe stream URLs fail without opening a player", () => {
  for (const hash of ["", "#main", "#share=", "#share=!!!", "#share=e30"]) {
    assert.equal(readShare(hash), null);
  }
  for (const data of [
    { kind: "movie", url: "javascript:alert(1)" },
    { kind: "movie", url: "https://user:pass@example.org/movie.mp4" },
    { kind: "series", url: movie.streamUrl },
    {
      kind: "series",
      url: movie.streamUrl,
      episode: { title: "A", number: -1, season: 1 },
    },
    { kind: "unknown", url: movie.streamUrl },
  ]) {
    const encoded = Buffer.from(
      JSON.stringify({ title: "Teste", ...data }),
    ).toString("base64url");
    assert.equal(readShare(sharePrefix + encoded), null);
  }
});
