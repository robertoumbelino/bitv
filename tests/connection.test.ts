import { test } from "node:test";
import assert from "node:assert/strict";
import {
  corePlayPlaylistUrl,
  corePlayIdentityUrl,
  migrateCorePlayUrl,
  normalizeSourceConfig,
  sourceIdentity,
  sourceUrl,
} from "../src/lib/connection";
import { parseM3U } from "../src/lib/m3u/parser";

test("Core Play credentials cannot override the host or other URL parameters", () => {
  const username = "sample+user&output=ts";
  const password = " space &?#/+ç ";
  const url = new URL(corePlayPlaylistUrl(` ${username} `, password));
  assert.equal(url.origin, "http://dde11.com");
  assert.equal(url.pathname, "/get.php");
  assert.equal(url.searchParams.get("username"), username);
  assert.equal(url.searchParams.get("password"), password);
  assert.equal(url.searchParams.get("type"), "m3u_plus");
  assert.equal(url.searchParams.get("output"), "hls");
  assert.equal([...url.searchParams].length, 4);
  assert.equal(url.hash, "");
});

test("host migration preserves credentials and only rewrites the former Core Play origin", () => {
  const legacy =
    "http://cdc22.com/get.php?username=a%2Bb&password=%20%26%3F%23%2F%2B%C3%A7%20&type=m3u_plus&output=hls";
  const next = migrateCorePlayUrl(legacy);
  assert.equal(next, legacy.replace("http://cdc22.com", "http://dde11.com"));
  assert.equal(corePlayIdentityUrl(next), legacy);
  assert.equal(migrateCorePlayUrl(next), next);
  for (const input of [
    "https://other.example/list.m3u?host=http://cdc22.com",
    "http://cdc22.com.example/get.php",
    "http://cdc22.com:8080/get.php",
    "invalid URL",
  ])
    assert.equal(migrateCorePlayUrl(input), input);
});

test("M3U refresh keeps movie, channel and episode IDs after the Core Play host changes", () => {
  const playlist =
    "#EXTM3U\n#EXTINF:-1,Movie\nhttp://cdc22.com/movie/user/pass/1.mp4\n#EXTINF:-1,Channel\nhttp://cdc22.com/live/user/pass/2.m3u8\n#EXTINF:-1,Series S01E01\nhttp://cdc22.com/series/user/pass/3.mp4";
  const before = parseM3U(playlist, "http://cdc22.com/get.php");
  const after = parseM3U(
    playlist.replaceAll("cdc22.com", "dde11.com"),
    "http://dde11.com/get.php",
  );
  assert.deepEqual(
    after.items.map((item) => item.id),
    before.items.map((item) => item.id),
  );
  assert.equal(after.items[2].episodes![0].id, before.items[2].episodes![0].id);
  assert.equal(new URL(after.items[0].streamUrl!).hostname, "dde11.com");
});

test("Core Play accounts store credentials without a host and resolve the current provider URL", () => {
  const account = normalizeSourceConfig({
    provider: "core-play",
    name: "Core Play",
    username: " user+name ",
    password: " pass&+ç ",
  });
  assert.deepEqual(account, {
    provider: "core-play",
    name: "Core Play",
    username: "user+name",
    password: " pass&+ç ",
  });
  assert.equal("url" in account, false);
  const resolved = new URL(sourceUrl(account));
  assert.equal(resolved.origin, "http://dde11.com");
  assert.equal(resolved.searchParams.get("password"), " pass&+ç ");
  const legacy = normalizeSourceConfig(
    sourceUrl(account).replace("dde11.com", "cdc22.com"),
  );
  const current = normalizeSourceConfig(sourceUrl(account));
  assert.deepEqual(legacy, account);
  assert.deepEqual(current, account);
  assert.equal(sourceIdentity(legacy), sourceIdentity(account));
  assert.notEqual(
    sourceIdentity({
      ...account,
      provider: "core-play",
      username: "another",
      password: " pass&+ç ",
    }),
    sourceIdentity(account),
  );
});

test("custom playlists keep their full URL and additional parameters", () => {
  for (const url of [
    "https://example.com/list.m3u?token=secret",
    corePlayPlaylistUrl("user", "pass") + "&token=secret",
    corePlayPlaylistUrl("user", "pass").replace("output=hls", "output=ts"),
  ]) {
    const config = normalizeSourceConfig(url);
    assert.equal(sourceUrl(config), url);
    assert.notEqual(config.provider, "core-play");
  }
});

test("previous Core Play host migrates to the current host with a stable identity", () => {
  const previous =
    "http://aze11.com/get.php?username=user&password=pass&type=m3u_plus&output=hls";
  const current = previous.replace("aze11.com", "dde11.com");
  assert.equal(migrateCorePlayUrl(previous), current);
  assert.equal(corePlayIdentityUrl(previous), corePlayIdentityUrl(current));
  assert.deepEqual(
    normalizeSourceConfig(previous),
    normalizeSourceConfig(current),
  );
});
