import { test } from "node:test";
import assert from "node:assert/strict";
import { corePlayPlaylistUrl } from "../src/lib/connection";

test("Core Play credentials cannot override the host or other URL parameters", () => {
  const username = "sample+user&output=ts";
  const password = " space &?#/+ç ";
  const url = new URL(corePlayPlaylistUrl(` ${username} `, password));
  assert.equal(url.origin, "http://cdc22.com");
  assert.equal(url.pathname, "/get.php");
  assert.equal(url.searchParams.get("username"), username);
  assert.equal(url.searchParams.get("password"), password);
  assert.equal(url.searchParams.get("type"), "m3u_plus");
  assert.equal(url.searchParams.get("output"), "hls");
  assert.equal([...url.searchParams].length, 4);
  assert.equal(url.hash, "");
});
