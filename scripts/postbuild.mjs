import { copyFile, writeFile } from "node:fs/promises";
// Surge serves 200.html for SPA routes, including dynamic media IDs and reloads.
await copyFile("out/index.html", "out/200.html");
await writeFile("out/CNAME", "bitv.surge.sh\n");
console.log("Bitv: exportação estática pronta em out/");
