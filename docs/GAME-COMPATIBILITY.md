# PoE2 1.0.1 compatibility

Version `3.0.7-barter.3` refreshes full-release game data and adds Character
Gear. The manual testing checklist is below.

## Confirmed patch impact

Official sources:

- [1.0.0 full release](https://pathofexile2.com/community/post/683)
- [1.0.1](https://pathofexile2.com/community/post/24252)

The full release adds sword, dagger and trap bases, many other bases and unique
items, changes caster gem-level affixes from suffixes to prefixes, changes many
modifier ranges, and removes several obtainable modifiers. The overlay's
bundled item/stat catalogs, trade category mapping, modifier ranges and
Desecrate outcome pools are affected. These datasets have been refreshed;
the parser now understands the maintained snapshot's context-dependent stat
groups, rather than flattening them into an arbitrary trade stat.

1.0.0c renamed Crimson Copper/Leather/Silver to Sanguar Resin/Thread/Oil.
1.0.1 adds Bat Idol, Enriched Crimson/Bloodstone Amulets, Essence of the Sanguar,
Bloodbound Essence, Toxic Residue and Scattered Fragments, and enables
Goldshaper, Gatecrasher and Zalatl's Ire. English search includes them. Existing
exchange API IDs are retained when display names change.

Conquerors of Wraeclast and its HC variant are discovered from GGG and Scout.
Auto prefers the current softcore league. Saved explicit leagues are preserved;
choose Auto or Conquerors in Settings to leave an old league. Early Access
items remain accessible, so removed drops are not deleted from historical
catalogs and unknown recorded endpoints remain visible.

Direct Barter and Market Movers still use only recorded GGG market pairs for
membership and ranking. Catalog additions do not invent markets, prices,
current availability or stock.

## Data provenance and refresh

- EE2 source/data: `a025aebee21c7cda8076186806df482bba791204`.
- RePoE metadata for English additions: `cc38b76790fe8acd7443188a16d52139c8c7eba8`.
- English missing names and unique/base identities are checked against GGG's
  public trade item catalog. `renderer/game-data.json` records additions and
  any unresolved entries.
- Existing EE2 MIT and application GPL notices are retained.
- Missing artwork is repaired across all six parser languages from exact
  canonical names in the same pinned RePoE export. Images are bundled under
  `renderer/vendor/ee2/data/artwork` and shared by Gear, Price Check and other
  item lookups. The repair adds no runtime image host. A missing/ambiguous
  exported asset uses a clearly generic category icon, not guessed item art.
  `artwork-manifest.json` records exact replacements and unresolved images;
  game-art ownership and exporter attribution are retained beside the files.

From the repository root, with the locked dependencies restored:

```powershell
node scripts\vendor-ee2-lang.mjs --ref a025aebee21c7cda8076186806df482bba791204 en ru pt de fr es
node scripts\update-game-data.mjs
node scripts\gen-mod-ranges.mjs
node scripts\gen-desecration-pool.mjs
node scripts\gen-cx-map.mjs "Conquerors of Wraeclast"
npm.cmd run build:item
npm.cmd run test:barter
npm.cmd run test:release
node scripts\smoke-release.js "dist\win-unpacked\POE2 Direct Barter Fork.exe"
```

The release smoke uses a loopback-only debugger to set a temporary app-data
root before startup, then checks the real executable, league list and parser.
It closes only its own process and removes only its own temporary profile.
It does not install/uninstall the app or test in-game capture.

Generators report unmatched modifiers instead of inventing trade hashes.
`update-game-data.mjs` also runs the shared artwork repair after updating items.
To repeat just the icon audit/repair, use `npm.cmd run update:artwork`; each
language's binary indexes are rebuilt after its item records change.
The six parser languages use the maintained EE2 snapshot; supplemental 1.0.1
definitions are English. New socketables without EE2 augment definitions do
not gain guessed socket effects. Unknown item modifiers still need review.

## Outstanding issues and manual test scope

Application IPC and automatic Windows display capture accept only the bundled
overlay's main frame. Local application windows block navigation away from their
own document. Screenshot previews use separate private temporary directories.
Remote quantities, listing values and icon attributes are escaped before display.
Currency Exchange responses have a 64 MiB limit; Trade API responses have an
8 MiB limit.

The optional backend's sample uploads now use a serialized coordinator for
quotas and closure, with bounded multipart intake. New coordinators start closed.
See [backend setup and migration](../backend/README.md) before deploying or
enabling uploads.

- [POE2-VibeTools/poe2-currency-overlay#9](https://github.com/POE2-VibeTools/poe2-currency-overlay/issues/9):
  Holy Longsword is now in the database with two-handed sword trade mapping.
  The copied rare-item case has a parser regression test; in-game capture and
  listing results still need manual verification.
- [POE2-VibeTools/poe2-currency-overlay#8](https://github.com/POE2-VibeTools/poe2-currency-overlay/issues/8):
  global Ctrl+F interception outside the game remains outstanding. Rebind the
  Price Check shortcuts in Settings if they conflict.
- GeForce Now, AUR packaging and additional interface languages are separate
  feature requests, not game-data fixes.
- Character Gear ([#7](https://github.com/golybevalexander-del/poe2-currency-overlay/issues/7))
  includes a compact paper doll, six charms and categorized source breakdowns.
  See [Character Gear usage](CHARACTER-GEAR.md).

Net Worth recognizes predefined stash layouts, not arbitrary backpack inventory.
Patch notes cannot establish screen coordinates for new slots. Full-release
stash capture, the price dialog, controller/couch-co-op layouts and in-game
hotkeys need screenshot/in-game verification; counts may be incomplete.
The UI warns about this. No slot positions or inventory automation were added.

Test Settings league switching, Holy Longsword and trap Price Check, the new
item-name searches, and Direct Barter/Market Movers in Conquerors. Compare stash
counts manually before using totals. Exit any other overlay before testing
shared hotkeys; this fork keeps its separate profile and disables upstream
updates and submissions.

Localization key verification works in this checkout. The full translation
checker requires the upstream-maintained, ignored `dev-docs/i18n/_meta.json`,
which is not shipped in Git; it cannot complete without that authoring data.
