// Supplement the maintained EE2 snapshot with released English trade items.
// Trade defines searchable names/bases; RePoE supplies exact game metadata.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "renderer", "vendor", "ee2", "data", "en");
const REPOE_REF = "cc38b76790fe8acd7443188a16d52139c8c7eba8";
const REPOE = `https://raw.githubusercontent.com/repoe-fork/poe2/${REPOE_REF}/data`;
const EE2_REF = "a025aebee21c7cda8076186806df482bba791204";
const UA = "POE2-Direct-Barter-Fork/game-data-refresh";

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

const [bases, gems, uniques, trade, staticData] = await Promise.all([
  get(`${REPOE}/base_items.json`),
  get(`${REPOE}/skill_gems.json`),
  get(`${REPOE}/uniques.json`),
  get("https://www.pathofexile.com/api/trade2/data/items"),
  get("https://www.pathofexile.com/api/trade2/data/static"),
]);
if (!Array.isArray(trade.result)) throw new Error("Invalid official trade item catalog");
const items = (await fs.readFile(path.join(DATA, "items.ndjson"), "utf8"))
  .trim().split("\n").map(JSON.parse);
const byBase = new Map();
for (const base of Object.values(bases)) {
  if (base.release_state !== "released" || base.item_class === "QuestItem") continue;
  const list = byBase.get(base.name) || [];
  list.push(base);
  byBase.set(base.name, list);
}
const gemByName = new Map(Object.values(gems)
  .filter((g) => g.base_item.release_state === "released")
  .map((g) => [g.base_item.display_name, g]));
const uniqueByName = new Map(Object.values(uniques).filter((u) => !u.is_alternate_art).map((u) => [u.name, u]));
const keys = new Set(items.map((i) => `${i.namespace}:${i.refName}:${i.unique?.base || ""}`));
const artUrl = (info) => {
  const art = info?.visual_identity?.dds_file;
  return art ? `https://web.poecdn.com/image/${art.replace(/\.dds$/, "")}.png` : "";
};
const added = [];
const unresolved = [];
const staticIcons = new Map();
for (const group of staticData.result) for (const item of group.entries) {
  if (item.text && item.image?.startsWith("/gen/image/")) {
    staticIcons.set(item.text, `https://web.poecdn.com${item.image}`);
  }
}
const classes = { StackableCurrency: "Currency", ActiveSkillGem: "Active Skill Gem",
  SupportSkillGem: "Support Skill Gem", MetaSkillGem: "MetaSkillGem" };

for (const group of trade.result) {
  for (const entry of group.entries) {
    const namespace = entry.flags?.unique ? "UNIQUE" : group.id === "gem" ? "GEM" : "ITEM";
    const name = namespace === "UNIQUE" ? entry.name : entry.type;
    if (!name) continue;
    const key = `${namespace}:${name}:${namespace === "UNIQUE" ? entry.type : ""}`;
    if (keys.has(key)) continue;
    const candidates = byBase.get(entry.type) || [];
    // Do not guess between different item classes sharing a display name.
    const base = new Set(candidates.map((b) => b.item_class)).size === 1 ? candidates[0] : null;
    const gem = namespace === "GEM" ? gemByName.get(name) : null;
    if (!base && !gem) { unresolved.push({ name, base: entry.type, group: group.id }); continue; }
    const info = namespace === "UNIQUE" ? uniqueByName.get(name) : base;
    const record = {
      name, refName: name, namespace,
      icon: artUrl(info), tags: base?.tags || [],
      w: base?.inventory_width || 1, h: base?.inventory_height || 1,
    };
    if (namespace === "UNIQUE") record.unique = { base: entry.type };
    else record.craftable = { category: gem
      ? gem.gem_type === "support" ? "Support Skill Gem" : gem.gem_type === "meta" ? "MetaSkillGem" : "Active Skill Gem"
      : classes[base.item_class] || base.item_class };
    items.push(record);
    keys.add(key);
    added.push({ name, namespace, base: record.unique?.base || null });
  }
}

for (const item of items) {
  const icon = item.namespace !== "UNIQUE" && staticIcons.get(item.refName);
  if (icon && !/^https:\/\/web\.poecdn\.com\/gen\/image\//.test(item.icon || "")) item.icon = icon;
}

// Keep variants contiguous for the binary-search reader, with EE2's existing
// variants first. Its name iterators depend on spaces after JSON colons.
items.sort((a, b) => a.namespace.localeCompare(b.namespace) || a.refName.localeCompare(b.refName));
const text = items.map((item) => JSON.stringify(item).replace(/("(?:\\.|[^"\\])*"):/g, "$1: ")).join("\n") + "\n";
await fs.writeFile(path.join(DATA, "items.ndjson"), text);
execFileSync(process.execPath, [path.join(ROOT, "scripts", "gen-ee2-index.mjs"), "en"], { stdio: "inherit" });
await fs.writeFile(path.join(ROOT, "renderer", "game-data.json"), JSON.stringify({
  gameVersion: "1.0.1", league: "Conquerors of Wraeclast",
  generated: new Date().toISOString().slice(0, 10),
  ee2Ref: EE2_REF, repoeRef: REPOE_REF,
  tradeSource: "https://www.pathofexile.com/api/trade2/data/items",
  supplementalLanguage: "en", added, unresolved,
  limits: [
    "Localized parser snapshots follow the maintained EE2 data; 1.0.1 supplements are English.",
    "New socketables without EE2 augment definitions do not have inferred socket effects.",
    "Stash layouts require in-game screenshot verification; no coordinates are inferred from patch notes."
  ]
}, null, 2) + "\n");
console.log(`English trade additions: ${added.length}; unresolved entries: ${unresolved.length}`);
if (unresolved.length) console.log(JSON.stringify(unresolved));
execFileSync(process.execPath, [path.join(ROOT, "scripts", "update-item-artwork.mjs")], { stdio: "inherit" });
