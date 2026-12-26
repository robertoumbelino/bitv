import { test } from "node:test";
import assert from "node:assert/strict";
import { adjacent, gridIndex, remoteKey } from "../src/lib/remote";

test("remote keys work with named keys and numeric TV codes", () => {
  for (const key of ["Enter", "OK", "Select", "Accept"])
    assert.equal(remoteKey({ key, keyCode: 0 }), "Enter");
  for (const keyCode of [8, 27, 461, 10009])
    assert.equal(remoteKey({ key: "Unidentified", keyCode }), "Back");
  for (const [keyCode, key] of [
    [13, "Enter"],
    [37, "ArrowLeft"],
    [38, "ArrowUp"],
    [39, "ArrowRight"],
    [40, "ArrowDown"],
  ] as const)
    assert.equal(remoteKey({ key: "", keyCode }), key);
  assert.equal(remoteKey({ key: "a", keyCode: 65 }), undefined);
});

test("grid navigation keeps columns, stops at edges and reaches a partial last row", () => {
  for (const columns of [2, 3, 4, 5, 6, 7]) {
    const move = (i: number, direction: Parameters<typeof gridIndex>[3]) =>
      gridIndex(i, columns, columns * 2 + 1, direction);
    assert.equal(move(columns - 1, "ArrowRight"), undefined);
    assert.equal(move(columns, "ArrowLeft"), undefined);
    assert.equal(move(0, "ArrowUp"), undefined);
    assert.equal(move(0, "ArrowRight"), 1);
    assert.equal(move(1, "ArrowLeft"), 0);
    assert.equal(move(1, "ArrowDown"), columns + 1);
    assert.equal(move(columns + 1, "ArrowUp"), 1);
    assert.equal(move(columns + 1, "ArrowDown"), columns * 2);
    assert.equal(move(columns * 2, "ArrowDown"), undefined);
    assert.equal(move(columns * 2, "ArrowRight"), undefined);
  }
});

test("a rail moves offscreen horizontally and changes rows by visible position", () => {
  const targets = [
    { item: "nav", row: "header", x: 500, top: 50, bottom: 90 },
    { item: "movie1", row: "movies", x: -200, top: -60, bottom: -20 },
    { item: "movie2", row: "movies", x: 100, top: -60, bottom: -20 },
    { item: "movie3", row: "movies", x: 400, top: -60, bottom: -20 },
    { item: "series1", row: "series", x: 132, top: 250, bottom: 290 },
    { item: "series2", row: "series", x: 442, top: 250, bottom: 290 },
  ];
  assert.equal(adjacent(targets, "movie2", "ArrowLeft"), "movie1");
  assert.equal(adjacent(targets, "movie3", "ArrowDown"), "series2");
  assert.equal(adjacent(targets, "series1", "ArrowUp"), "movie2");
  assert.equal(adjacent(targets, "movie2", "ArrowUp"), "nav");
  assert.equal(adjacent(targets, "series2", "ArrowRight"), undefined);
});

test("wrapped controls form distinct rows without jumping to a different section", () => {
  const targets = [
    { item: "query", row: "toolbar", x: 100, top: 50, bottom: 90 },
    { item: "filter", row: "toolbar", x: 50, top: 100, bottom: 140 },
    { item: "sort", row: "toolbar", x: 210, top: 113, bottom: 131 },
    { item: "channel", row: "channels", x: 140, top: 105, bottom: 145 },
  ];
  assert.equal(adjacent(targets, "query", "ArrowRight"), undefined);
  assert.equal(adjacent(targets, "query", "ArrowDown"), "filter");
  assert.equal(adjacent(targets, "filter", "ArrowRight"), "sort");
  assert.equal(adjacent(targets, "sort", "ArrowRight"), undefined);
  assert.equal(adjacent(targets, "sort", "ArrowDown"), "channel");
});
