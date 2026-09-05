import { openDB } from "idb";
import type { SavedState, Media, Library } from "@/types/media";
const db = () =>
  openDB("bitv", 1, {
    upgrade(database) {
      database.createObjectStore("state");
      database.createObjectStore("details");
    },
  });
export async function readState(): Promise<Partial<SavedState>> {
  const database = await db();
  const entries = await database.getAllKeys("state");
  const values = await database.getAll("state");
  return Object.fromEntries(entries.map((key, i) => [String(key), values[i]]));
}
export async function saveField<K extends keyof SavedState>(
  key: K,
  value: SavedState[K],
) {
  const database = await db();
  await database.put("state", value, key);
}
export async function saveState(state: SavedState) {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  await tx.objectStore("state").clear();
  await tx.objectStore("details").clear();
  for (const [key, value] of Object.entries(state))
    await tx.objectStore("state").put(value, key);
  await tx.done;
}
export async function replaceLibrary(library: Library) {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  const current: Library | undefined = await tx
    .objectStore("state")
    .get("library");
  // Another tab may have removed or replaced this source during the download.
  if (current?.sourceId !== library.sourceId) {
    await tx.done;
    throw new Error("A biblioteca foi alterada em outra aba. Reabra o Bitv.");
  }
  await tx.objectStore("state").put(library, "library");
  await tx.objectStore("details").clear();
  await tx.done;
}
export async function clearState() {
  const database = await db();
  const tx = database.transaction(["state", "details"], "readwrite");
  await tx.objectStore("state").clear();
  await tx.objectStore("details").clear();
  await tx.done;
}
export async function readDetails(
  key: string,
): Promise<Partial<Media> | undefined> {
  return (await db()).get("details", key);
}
export async function saveDetails(key: string, media: Partial<Media>) {
  await (await db()).put("details", media, key);
}
