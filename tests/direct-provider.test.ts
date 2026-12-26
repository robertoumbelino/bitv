import { test } from "node:test";
import assert from "node:assert/strict";
import { api, setSource } from "../src/lib/client-api";
import {
  directFetch,
  readLimited,
  validateUrl,
  playableUrl,
} from "../src/lib/direct-fetch";
import { loadCatalog, loadEpg } from "../src/lib/provider";
const source =
  "http://provider.example/get.php?username=demo-user&password=demo-pass&type=m3u_plus";

test("connect and catalog use the provider directly and omit browser cookies", async (t) => {
  const requests: URL[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: string, init: RequestInit) => {
      const url = new URL(input);
      requests.push(url);
      assert.equal(url.origin, "http://provider.example");
      assert.equal(init.credentials, "omit");
      assert.equal(init.referrerPolicy, "no-referrer");
      assert.equal(url.searchParams.get("username"), "demo-user");
      return Response.json({ user_info: { auth: 1, status: "Active" } });
    },
  );
  assert.deepEqual(await api("connect", { url: source }), { mode: "xtream" });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].pathname, "/player_api.php");
});
test("catalog normalizes categories and direct video URLs, without duplicate IDs", async (t) => {
  t.mock.method(globalThis, "fetch", async (input: string) => {
    const action = new URL(input).searchParams.get("action");
    return Response.json(
      action?.endsWith("categories")
        ? [{ category_id: "1", category_name: "Filmes | Drama" }]
        : [
            {
              stream_id: 7,
              name: "Teste",
              category_id: "1",
              container_extension: "mp4",
            },
            { stream_id: 7, name: "Duplicado", category_id: "1" },
          ],
    );
  });
  const items = await loadCatalog(source, "movie");
  assert.equal(items.length, 1);
  assert.equal(items[0].category, "Filmes | Drama");
  assert.equal(
    items[0].streamUrl,
    "http://provider.example/movie/demo-user/demo-pass/7.mp4",
  );
});
test("provider authentication failure is not mistaken for an M3U source", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ user_info: { auth: 0, status: "Expired" } }),
  );
  await assert.rejects(
    () => api("connect", { url: source }),
    /não foi autorizada/,
  );
});
test("direct player preserves signed stream parameters and does not call a backend", async (t) => {
  t.mock.method(globalThis, "fetch", () => {
    throw new Error("No request expected");
  });
  setSource(source);
  const url = "http://provider.example/live/test.m3u8?token=example-signature";
  assert.deepEqual(await api("play", { url }), { url, hls: true });
  for (const bad of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "https://u:p@provider.example",
  ])
    assert.throws(() => validateUrl(bad));
  setSource("");
  assert.deepEqual(await api("play", { url }), { url, hls: true });
  await assert.rejects(
    () => api("library", { kind: "movie" }),
    /Conecte sua biblioteca/,
  );
});
test("network and HTTP errors do not disclose authenticated URLs", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("failed " + source);
  });
  await assert.rejects(
    () => directFetch(source),
    (error) =>
      error instanceof Error &&
      /CORS/.test(error.message) &&
      !error.message.includes("demo-pass"),
  );
  t.mock.restoreAll();
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("Forbidden", { status: 403 }),
  );
  await assert.rejects(() => directFetch(source), /HTTP 403/);
});
test("streamed text enforces limits even without Content-Length and decodes split UTF-8", async () => {
  const bytes = new TextEncoder().encode("ação");
  const response = new Response(
    new ReadableStream({
      start(c) {
        for (const byte of bytes) c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    }),
  );
  assert.equal(await readLimited(response, 20), "ação");
  await assert.rejects(
    () => readLimited(new Response("12345"), 4),
    /tamanho permitido/,
  );
});
test("EPG base64 decodes accented UTF-8 without Node Buffer in application code", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      epg_listings: [
        {
          title: Buffer.from("Notícias").toString("base64"),
          description: Buffer.from("Edição da manhã").toString("base64"),
          start_timestamp: 100,
          stop_timestamp: 200,
        },
      ],
    }),
  );
  const programs = await loadEpg(source, "7");
  assert.equal(programs[0].title, "Notícias");
  assert.equal(programs[0].description, "Edição da manhã");
});
test("HTTPS deployment reports HTTP mixed content before requesting the provider", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "location");
  Object.defineProperty(globalThis, "location", {
    configurable: true,
    value: { protocol: "https:" },
  });
  try {
    assert.throws(() => playableUrl(source), /Abra o Bitv por HTTP/);
  } finally {
    if (previous) Object.defineProperty(globalThis, "location", previous);
    else Reflect.deleteProperty(globalThis, "location");
  }
});
