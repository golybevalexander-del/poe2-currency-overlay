// vendor-ee2-lang.mjs - pull one or more language data sets for the vendored EE2 parser.
//
//   node scripts/vendor-ee2-lang.mjs ru pt de fr es
//   node scripts/vendor-ee2-lang.mjs            (defaults to the five we ship)
//
// Why this exists: the parser reads items/stats for ONE language at a time and we only
// vendored `en`. A player running a Russian client copies Russian item text, which the
// English data cannot match at all - the price check simply fails. Each language is ~2.7MB
// against a ~97MB installer, so we ship them rather than downloading at runtime.
//
// Upstream ships the .ndjson + client_strings only; the four *.index.bin lookup files are a
// build artifact, so gen-ee2-index.mjs regenerates them per language afterwards.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA_ROOT = path.join(HERE, "..", "renderer", "vendor", "ee2", "data");
const args = process.argv.slice(2);
const refIndex = args.indexOf("--ref");
const ref = refIndex < 0 ? "master" : args.splice(refIndex, 2)[1];
if (!ref || !/^[a-zA-Z0-9._/-]+$/.test(ref)) throw new Error("Invalid EE2 source ref");
const RAW = `https://raw.githubusercontent.com/Kvan7/Exiled-Exchange-2/${ref}/renderer/public/data`;
// app_i18n.json is EE2's OWN interface translation - we have our own catalogs, skip it.
const FILES = ["items.ndjson", "stats.ndjson", "client_strings.js"];
const DEFAULT_LANGS = ["ru", "pt", "de", "fr", "es"];

const langs = args.length ? args : DEFAULT_LANGS;
if (langs.some((lang) => !/^(en|ru|pt|de|fr|es)$/.test(lang))) throw new Error("Unsupported parser language");
const catalog = JSON.parse(fs.readFileSync(path.join(HERE, "..", "cx-catalog.json"), "utf8"));
const tagsByName = new Map();
for (const [id, item] of Object.entries(catalog)) {
  const ids = tagsByName.get(item.text) || new Set();
  ids.add(id);
  tagsByName.set(item.text, ids);
}

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

for (const lang of langs) {
  const dir = path.join(DATA_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });
  let bytes = 0;
  for (const file of FILES) {
    let buf = await get(`${RAW}/${lang}/${file}`);
    if (file === "items.ndjson") {
      const lines = buf.toString("utf8").trim().split("\n");
      const valid = lines.map(JSON.parse).filter((item) => {
        return typeof item.name === "string" && typeof item.refName === "string";
      });
      if (valid.length !== lines.length) console.warn(`${lang}: excluded ${lines.length - valid.length} unnamed upstream placeholders`);
      for (const item of valid) {
        const ids = tagsByName.get(item.refName);
        if (!item.tradeTag && item.namespace !== "UNIQUE" && ids?.size === 1) {
          item.tradeTag = [...ids][0];
        }
      }
      buf = Buffer.from(valid.map((item) => JSON.stringify(item).replace(/("(?:\\.|[^"\\])*"):/g, "$1: ")).join("\n") + "\n");
    }
    fs.writeFileSync(path.join(dir, file), buf);
    bytes += buf.length;
  }
  // the runtime binary-searches these; they must match the .ndjson byte-for-byte
  execFileSync(process.execPath, [path.join(HERE, "gen-ee2-index.mjs"), lang], { stdio: "inherit" });
  console.log(`  ${lang}: ${(bytes / 1048576).toFixed(1)}MB downloaded + indexes rebuilt`);
}
console.log(`done: ${langs.join(", ")}`);
