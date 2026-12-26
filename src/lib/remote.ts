export type Direction = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown";
type RemoteKey = Direction | "Enter" | "Back";

const legacyKeys: Record<number, RemoteKey> = {
  8: "Back",
  13: "Enter",
  27: "Back",
  37: "ArrowLeft",
  38: "ArrowUp",
  39: "ArrowRight",
  40: "ArrowDown",
  461: "Back",
  10009: "Back",
};

export function remoteKey(
  event: Pick<KeyboardEvent, "key" | "keyCode">,
): RemoteKey | undefined {
  switch (event.key) {
    case "ArrowLeft":
    case "ArrowRight":
    case "ArrowUp":
    case "ArrowDown":
    case "Enter":
      return event.key;
    case "OK":
    case "Select":
    case "Accept":
      return "Enter";
    case "Escape":
    case "Backspace":
    case "BrowserBack":
    case "GoBack":
    case "Back":
      return "Back";
    default:
      return legacyKeys[event.keyCode];
  }
}

type Target<T> = { item: T; row: T; top: number; bottom: number; x: number };

// DOM order defines the sequence of sections, even when a sticky header
// or a separately scrolled channel list overlaps another row on screen.
export function adjacent<T>(
  targets: Target<T>[],
  current: T,
  direction: Direction,
) {
  const rows: Target<T>[][] = [];
  for (const target of targets) {
    const row = rows[rows.length - 1];
    if (
      !row ||
      row[0].row !== target.row ||
      row[0].bottom <= target.top ||
      target.bottom <= row[0].top
    )
      rows.push([target]);
    else row.push(target);
  }
  const index = rows.findIndex((row) =>
    row.some(({ item }) => item === current),
  );
  if (index < 0) return;
  const row = rows[index];
  const column = row.findIndex(({ item }) => item === current);
  if (direction === "ArrowLeft") return row[column - 1]?.item;
  if (direction === "ArrowRight") return row[column + 1]?.item;

  const next = rows[index + (direction === "ArrowUp" ? -1 : 1)];
  if (!next) return;
  const x = row[column].x;
  return next.reduce((best, candidate) =>
    Math.abs(candidate.x - x) < Math.abs(best.x - x) ? candidate : best,
  ).item;
}

// At the edge, let the caller look for a different row or section.
export function gridIndex(
  index: number,
  columns: number,
  count: number,
  direction: Direction,
) {
  switch (direction) {
    case "ArrowRight":
      if (index % columns < columns - 1 && index + 1 < count) return index + 1;
      break;
    case "ArrowLeft":
      if (index % columns > 0) return index - 1;
      break;
    case "ArrowUp":
      if (index >= columns) return index - columns;
      break;
    case "ArrowDown":
      if (index - (index % columns) + columns < count)
        return Math.min(index + columns, count - 1);
  }
}
