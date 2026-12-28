// Repair missing/shared item artwork from exact names in the pinned game export.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { artworkLookup, needsArtwork, fallbackCategory, fallbackSvg } from "./item-artwork.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "renderer", "vendor", "ee2", "data");
const REF = "cc38b76790fe8acd7443188a16d52139c8c7eba8";
const SOURCE = `https://raw.githubusercontent.com/repoe-fork/poe2/${REF}/data`;
const LANGUAGES = ["en", "ru", "de", "fr", "es", "pt"];
async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error(`Artwork source HTTP ${response.status}: ${url}`);
  return response;
}
const [bases, gems, uniques, tree] = await Promise.all([
  ...["base_items", "skill_gems", "uniques"].map(async (name) => (await get(`${SOURCE}/${name}.json`)).json()),
  get(`https://api.github.com/repos/repoe-fork/poe2/git/trees/${REF}?recursive=1`).then((r) => r.json()),
]);
if (tree.truncated) throw new Error("Artwork source tree is truncated; cannot verify exact exported paths");
const exported = new Set(tree.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path));
const lookup = artworkLookup(bases, gems, uniques);
const languages = new Map(), downloads = new Set(), unresolved = new Map();
for (const language of LANGUAGES) {
  const items = (await fs.readFile(path.join(DATA, language, "items.ndjson"), "utf8"))
    .trim().split("\n").map(JSON.parse);
  languages.set(language, items);
  for (const item of items) {
    if (!needsArtwork(item.icon)) continue;
    const art = lookup(item);
    if (!art || !exported.has(`data/${art}`)) {
      const key = `${item.namespace}:${item.refName}:${item.unique?.base || ""}`;
      unresolved.set(key, { namespace: item.namespace, name: item.refName, base: item.unique?.base || null,
        reason: !art ? "No unambiguous exact-name exported artwork" : "Artwork file absent from pinned export" });
      continue;
    }
    downloads.add(art);
  }
}
console.log(`Artwork files to verify/download: ${downloads.size}; unresolved exact identities: ${unresolved.size}`);
let next = 0;
const paths = [...downloads];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < paths.length) {
    const art = paths[next++], destination = path.join(DATA, "artwork", ...art.split("/"));
    let bytes;
    try { bytes = await fs.readFile(destination); }
    catch (err) {
      if (err.code !== "ENOENT") throw err;
      bytes = Buffer.from(await (await get(`${SOURCE}/${art.split("/").map(encodeURIComponent).join("/")}`)).arrayBuffer());
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, bytes);
    }
    if (bytes.length < 12 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") {
      throw new Error(`Not a WebP image: ${art}`);
    }
  }
}));
const counts = {};
for (const [language, items] of languages) {
  let repaired = 0, fallback = 0;
  for (const item of items) {
    if (!needsArtwork(item.icon)) continue;
    const art = lookup(item);
    if (downloads.has(art)) {
      item.icon = `ee2://root/data/artwork/${art.split("/").map(encodeURIComponent).join("/")}`;
      delete item.iconFallback;
      repaired++;
    } else {
      const category = fallbackCategory(item, items);
      const file = `${category.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.svg`;
      const folder = path.join(DATA, "artwork", "fallback");
      await fs.mkdir(folder, { recursive: true });
      await fs.writeFile(path.join(folder, file), fallbackSvg(category));
      item.icon = `ee2://root/data/artwork/fallback/${file}`;
      item.iconFallback = true;
      fallback++;
    }
  }
  counts[language] = { exact: repaired, fallback };
  await fs.writeFile(path.join(DATA, language, "items.ndjson"),
    items.map((item) => JSON.stringify(item).replace(/("(?:\\.|[^"\\])*"):/g, "$1: ")).join("\n") + "\n");
  execFileSync(process.execPath, [path.join(ROOT, "scripts", "gen-ee2-index.mjs"), language], { stdio: "inherit" });
}
await fs.writeFile(path.join(DATA, "artwork-manifest.json"), JSON.stringify({
  source: "https://github.com/repoe-fork/poe2", revision: REF,
  generated: new Date().toISOString().slice(0, 10), repaired: counts,
  files: paths.sort(), unresolved: [...unresolved.values()],
  notice: "Exact-name game artwork from the pinned RePoE export. Original game assets belong to Grinding Gear Games. No guessed images or runtime artwork downloads.",
}, null, 2) + "\n");
console.log(JSON.stringify({ repaired: counts, files: downloads.size, unresolvedExactArtwork: unresolved.size }, null, 2));
