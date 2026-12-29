# Character Gear

Character Gear breaks down the stats supplied by your saved equipment.

## Import and inspect

1. Open Character Gear. If hidden, enable **Show Character Gear tab** in
   Settings > App. Its tab can be closed, restored and reordered like other
   optional tabs.
2. Select the destination on the paper doll, copy an equipped item's complete
   text yourself in the game, then press Ctrl+V or the toolbar's **Paste item**.
   The selected compatible slot is used directly, including rings, weapons and
   charms. A mismatched item prompts you to select a matching slot.
3. Use the toolbar's **Bulk import** for several already-copied items.
   Bulk imports keep per-item destination choices; pasting
   several complete blocks also enters that review flow automatically.
   Duplicate destinations, invalid items
   and incompatible weapon/off-hand pairs block saving.
4. Review the old item, proposed modifiers and equipment-total changes.
   **Save reviewed changes** persists the entire reviewed batch. Cancel leaves
   the saved loadout unchanged. A save error preserves the previous loadout and
   keeps the review available for retry.
5. Choose a category in the right-hand panel. Click a stat to expand its source
   breakdown and highlight contributing slots. Click a colored slot tag to
   select its item.

## Categories and tiles

The paper doll stays on the left. The right-hand dropdown switches between:

| Category | Gear contributions |
| --- | --- |
| Resistances | Fire, Cold, Lightning, Chaos; maximum-resistance bonuses |
| Attributes | Strength, Dexterity, Intelligence; percentage increases |
| Life & Mana | Flat resources, percentage increases, regeneration, regeneration-rate modifiers and Life/Mana recovered on kill |
| Defences | Displayed Armour, Evasion, Energy Shield, Runic Ward and Block; additional flat and global modifiers |
| Utility | Item rarity, movement-speed modifiers, Spirit and skill-level bonuses |

The compact toolbar combines the active weapon set, selected slot, Paste,
Bulk import and save status. Help contains the usage hints. Equipment cards
show the item and selected-stat contribution; flasks use short cells and all
six charms share one row.

The selected-item inspector sits below the stats in the right column.
It shows the current category's first three modifiers, with other modifiers,
equipment adjustments and original text in expandable sections. Narrow
windows stack the equipment and right-hand column.

Every stat uses the same bordered tile. Its value, colored slot tags,
calculation notes and expanded breakdown stay inside that tile with consistent
padding. Wide stat panels use two tile columns. Only one source breakdown opens
at a time and uses the full panel width. Tags use general labels such as **Body armour +16%** and **Left ring
+12**. Their colors match the paper doll, and the slot labels identify them
independently of color.

The breakdown names the slot, printed modifier and modifier source. Equipment
adjustments show the before/after amount and the supplying slot. Conditional
effects sit below the active contributions. Optional percentage rows appear
when the loadout supplies those modifiers.

Flat values, percentage modifiers and regeneration use separate units and rows.
For example, Strength and increased Strength are separate contributions.
Displayed item defences already include local item modifiers; those local
modifiers appear in the inspector rather than being added again. Global
defence modifiers have their own rows. Attribute-derived character benefits and
skill DPS are outside these gear-source totals.

Life/Mana gained on kill use `/kill`, percentage recovery uses `%/kill`,
and regeneration keeps `/s`. Critical-kill and poisoned-enemy requirements
remain conditional. Shared Life-and-Mana regeneration modifiers contribute to
both rate rows.

Skill-level bonuses live in Utility. All skills, Spell skills, Attack skills,
Minion skills, elemental skill scopes and named skill types have separate
rows. A bonus to all skills stays distinct from a bonus to Spell or Fire Spell
skills, preserving each printed modifier and its supplying slot.

Artwork comes from the same shared item catalog as Price Check. Repaired
missing art is bundled locally and works without an image-host request. If
the exact asset is absent from the source export, a dashed generic category
icon is shown with an explicit inspector note; it does not change item
identity, eligibility, modifiers or totals.

The inspector lists tracked contributions and **Other recognized modifiers**,
including local defence and damage modifiers. It preserves copied ranges and
modifier sources. **Fractured Item** is item status, and **Right click to
drink...** is flask help text. Saved items are reparsed when the app restarts.

One loadout supports helmet, body armour, gloves, boots, belt, amulet, left and
right rings, two weapon/off-hand sets, life/mana flasks and six charm entries.
Older snapshots gain three new **Not imported** charm slots while retaining
their saved items. Flask and charm effects appear as conditional effects.
Gear uses Price Check's six-language parser. Price Check hotkeys keep their
existing routing; Gear imports use manual paste.

**Clear import** removes the saved item and makes a slot **Not imported**.
**Mark empty** removes the saved item and records a deliberately unused slot.
These are different: totals remain **Partial** while active slots are not
imported. Weapon set I/II selection is saved, and the inactive set is excluded.
Two-handed weapons exclude an off-hand except for a bow with a quiver. When a
replacement conflicts, you must explicitly review marking the other slot
empty; it is never silently discarded.

## Calculation rules

**Equipment totals** use saved gear and the active weapon set. Resistances are
uncapped gear contributions; passives, campaign penalties and active buffs
belong to the game's character totals.

- Exact ordinary and combined resistance lines expand into the appropriate
  elements. Maximum-resistance bonuses are shown separately. Negative values
  are retained.
- Implicit, explicit, crafted, fractured, desecrated and socket-granted lines
  use the shared parser's physical stat sources, not Price Check's pseudo
  filters or assumed quality/rune filling. They are counted once.
- Printed conditional bonuses and Bonded bonuses remain separate and inactive.
  Flask/charm contributions are listed as effects, not always-on equipment.
- Equipped-ring bonuses (including left/right-specific bonuses), ring/amulet
  bonuses and quiver bonuses adjust their target slots. The target's inspector
  names the source and shows the before/after amount so slot values reconcile.
  Chained scaling and fractional rounding are listed in the affected tile's
  calculation notes.
- An equipped item's **Your other Modifiers to Rarity of Items found do not
  apply** rule excludes other rarity contributions. Multiple competing
  exclusive rules are incomplete. **You cannot increase the Rarity of Items
  found** excludes positive rarity and adds its rule to the calculation notes.
- Unrecognized modifiers, unsupported relevant interactions, per-filled-socket
  bonuses without a reliable filled count, hidden unidentified modifiers and
  saved items that no longer parse are listed at their affected stats.
  Expand the tile to inspect the specific modifier or missing input.

## Local data and testing

The confirmed raw item text, explicit slot states, timestamps and active weapon
set live in `gear-loadout.json` under the isolated fork profile. Invalid files
are reported and not silently replaced with a fresh loadout. Importing and
calculating Gear never sends the text to a price/search API. Optional icons use
the app's existing GGG image host. See [privacy](../PRIVACY.md).

Run from the checkout with the locked dependencies restored:

```powershell
npm.cmd run test:gear
npm.cmd run test:gear-ux
node scripts\i18n-verify.mjs
```

The UI smoke runs the real application/parser/IPC against a temporary isolated
profile, confirms batches and replacements, exercises weapon conflicts and
state persistence through a renderer reload, and checks narrow layout. It
does not touch your saved loadout or prove in-game item-copy behavior.

Manual acceptance: paste your current gear, compare category breakdowns with
the tooltips, switch both weapon sets, assign all six charms and verify the
saved snapshot after a restart.
