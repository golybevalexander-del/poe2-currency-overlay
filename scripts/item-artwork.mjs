export function imagePath(dds) {
  if (typeof dds !== "string" || !/^Art\/[a-zA-Z0-9_ /.'()-]+\.dds$/.test(dds)
    || dds.split("/").includes("..")) return null;
  return dds.replace(/\.dds$/, ".webp");
}

export function artworkLookup(bases, gems, uniques) {
  const grouped = (records, nameOf, artOf) => {
    const map = new Map();
    for (const record of records) {
      const name = nameOf(record), art = imagePath(artOf(record));
      if (!name || !art) continue;
      const paths = map.get(name) || new Set();
      paths.add(art);
      map.set(name, paths);
    }
    return map;
  };
  const base = grouped(Object.values(bases), (b) => b.name, (b) => b.visual_identity?.dds_file);
  const gem = grouped(Object.values(gems), (g) => g.base_item?.display_name, (g) => {
    const metadata = bases[g.base_item?.id];
    return metadata?.visual_identity?.dds_file;
  });
  const unique = grouped(Object.values(uniques).filter((u) => !u.is_alternate_art),
    (u) => u.name, (u) => u.visual_identity?.dds_file);
  return (item) => {
    const candidates = (item.namespace === "UNIQUE" ? unique : item.namespace === "GEM" ? gem : base).get(item.refName);
    return candidates?.size === 1 ? [...candidates][0] : null;
  };
}

export function needsArtwork(icon) {
  return !icon || icon === "%NOT_FOUND%" || /^https:\/\/web\.poecdn\.com\/image\/Art\//.test(icon)
    || icon.startsWith("ee2://root/data/artwork/");
}

export function fallbackCategory(item, items) {
  if (item.namespace === "GEM") return "Gem";
  if (item.unique) {
    const categories = new Set(items.filter((base) => base.namespace === "ITEM" && base.refName === item.unique.base)
      .map((base) => base.craftable?.category).filter(Boolean));
    return categories.size === 1 ? [...categories][0] : "Item";
  }
  return item.craftable?.category || "Item";
}

export function fallbackSvg(category) {
  const escaped = category.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
  // Deliberately generic, not a stand-in picture of a different named item.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="80" viewBox="0 0 64 80" role="img" aria-label="Generic ${escaped} icon; exact artwork unavailable"><rect x="3" y="3" width="58" height="74" rx="8" fill="#242424" stroke="#b5ac98" stroke-dasharray="4 3"/><path d="M32 13 48 30 32 51 16 30Z" fill="#565047" stroke="#c9c1b0"/><text x="32" y="37" fill="#ece4d4" font-family="sans-serif" font-size="21" text-anchor="middle">?</text><text x="32" y="66" fill="#ece4d4" font-family="sans-serif" font-size="9" text-anchor="middle">${escaped.length > 12 ? escaped.slice(0, 10) + "..." : escaped}</text></svg>\n`;
}
