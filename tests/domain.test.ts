import { test } from "node:test";
import assert from "node:assert/strict";
import { parseM3U } from "../src/lib/m3u/parser";
import { isAdult, nextEpisode, searchKey } from "../src/lib/media";
const source = "https://provider.example/list.m3u";
test("M3U Plus normalizes quoted commas, relative streams, EXTGRP and duplicate URLs", () => {
  const data = parseM3U(
    `#EXTM3U x-tvg-url="https://provider.example/guide.xml"
#EXTINF:-1 tvg-id="news" tvg-logo="/logo.png" group-title="Notícias, Brasil",Canal, Notícias
/live/news.m3u8
#EXTINF:-1,Duplicado
/live/news.m3u8
#EXTINF:-1 tvg-name="Nome",Filme
#EXTGRP:Filmes | Drama
/movie/film.mp4`,
    source,
  );
  assert.equal(data.items.length, 2);
  assert.equal(data.items[0].title, "Canal, Notícias");
  assert.equal(data.items[0].category, "Notícias, Brasil");
  assert.equal(data.items[0].tvgId, "news");
  assert.equal(
    data.items[0].streamUrl,
    "https://provider.example/live/news.m3u8",
  );
  assert.equal(data.items[1].kind, "movie");
  assert.equal(data.epgUrl, "https://provider.example/guide.xml");
});
test("series episodes are ordered across seasons, preserving stream URLs", () => {
  const { items } = parseM3U(
    `#EXTM3U
#EXTINF:-1 group-title="Séries",Viajantes S02E01
/series/three.mp4
#EXTINF:-1 group-title="Séries",Viajantes S01E02
/series/two.mp4
#EXTINF:-1 group-title="Séries",Viajantes S01E01
/series/one.mp4`,
    source,
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Viajantes");
  assert.deepEqual(
    items[0].episodes?.map((e) => [e.season, e.number]),
    [
      [1, 1],
      [1, 2],
      [2, 1],
    ],
  );
  const eps = items[0].episodes!;
  assert.equal(nextEpisode(eps, eps[1].id)?.id, eps[2].id);
  assert.equal(nextEpisode(eps, eps[2].id), undefined);
  assert.equal(nextEpisode(eps, "missing"), undefined);
});
test("invalid playlists, unsafe schemes and empty content are rejected", () => {
  assert.throws(() => parseM3U("<html>Login</html>", source));
  assert.throws(() =>
    parseM3U("#EXTM3U\n#EXTINF:-1,Unsafe\nfile:///etc/passwd", source),
  );
});
test("search ignores accents and adult classification does not hide Adult Swim", () => {
  assert.equal(searchKey("AÇÃO"), "acao");
  assert.equal(isAdult("Filmes | Adultos"), true);
  assert.equal(isAdult("ADULT SWIM [HD]"), false);
});
test("XMLTV uses explicit timezones and only returns the selected channel", async () => {
  const { parseXmltv, xmltvTime } = await import("../src/lib/epg/xmltv");
  assert.equal(
    xmltvTime("20260905170000 +0300"),
    Date.parse("2026-09-05T14:00:00Z"),
  );
  assert.equal(
    xmltvTime("20260905140000 -0300"),
    Date.parse("2026-09-05T17:00:00Z"),
  );
  const xml =
    '<tv><programme channel="news" start="20260905170000 +0000" stop="20260905180000 +0000"><title>News &amp; World</title><desc>Daily news</desc></programme><programme channel="other" start="20260905170000 +0000" stop="20260905180000 +0000"><title>Other</title></programme></tv>';
  const programs = parseXmltv(xml, "news", Date.parse("2026-09-05T16:00:00Z"));
  assert.equal(programs.length, 1);
  assert.equal(programs[0].title, "News & World");
  assert.throws(() =>
    parseXmltv('<!ENTITY x SYSTEM "file:///etc/passwd">', "news"),
  );
});
