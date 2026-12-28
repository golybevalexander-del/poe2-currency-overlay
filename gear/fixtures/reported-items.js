'use strict';
// Regression item text with synthetic rare-item names.
module.exports = {
  amulet: `Item Class: Amulets
Rarity: Magic
Beryl Crimson Amulet of Plunder
--------
Requires: Level 2
--------
Item Level: 8
--------
{ Implicit Modifier \u2014 Life }
3.7(2-4) Life Regeneration per second
--------
{ Prefix Modifier "Beryl" (Tier: 13) \u2014 Mana }
+12(10-14) to maximum Mana
{ Suffix Modifier "of Plunder" (Tier: 3) }
7(6-10)% increased Rarity of Items found`,
  ring: `Item Class: Rings
Rarity: Rare
Sample Ring
Amethyst Ring
--------
Requires: Level 20
--------
Item Level: 25
--------
{ Implicit Modifier \u2014 Chaos, Resistance }
+10(7-13)% to Chaos Resistance
--------
{ Prefix Modifier "Humming" (Tier: 9) \u2014 Damage, Elemental, Lightning, Attack }
Adds 1 to 5(4-6) Lightning damage to Attacks
{ Prefix Modifier "Icy" (Tier: 7) \u2014 Damage, Elemental, Cold, Attack }
Adds 5(5-6) to 9(9-11) Cold damage to Attacks
{ Suffix Modifier "of the Cloud" (Tier: 8) \u2014 Elemental, Lightning, Resistance }
+10(6-10)% to Lightning Resistance
{ Suffix Modifier "of the Seal" (Tier: 8) \u2014 Elemental, Cold, Resistance }
+9(6-10)% to Cold Resistance
{ Suffix Modifier "of the Crystal" (Tier: 5) \u2014 Elemental, Fire, Cold, Lightning, Resistance }
+5(3-5)% to all Elemental Resistances`,
  body: `Item Class: Body Armours
Rarity: Rare
Sample Armour
Full Plate
--------
Armour: 574 (augmented)
--------
Requires: Level 33, 54 Str
--------
Sockets: S
--------
Item Level: 35
--------
+6 to Dexterity (rune)
--------
{ Fractured Prefix Modifier "Plated" (Tier: 7) \u2014 Armour }
+103(99-127) to Armour
{ Prefix Modifier "Lobstered" (Tier: 6) \u2014 Armour }
54(43-55)% increased Armour
{ Suffix Modifier "of Stone Skin" (Tier: 8) }
+41(30-49) to Stun Threshold
{ Suffix Modifier "of the Troll" (Tier: 6) \u2014 Life }
11.9(9.1-13) Life Regeneration per second
{ Suffix Modifier "of the Drake" (Tier: 6) \u2014 Elemental, Fire, Resistance }
+16(16-20)% to Fire Resistance
--------
Fractured Item`,
  dagger: `Item Class: Daggers
Rarity: Rare
Sample Dagger
Obsidian Dagger
--------
Physical Damage: 22-56 (augmented)
Lightning Damage: 2-65 (lightning)
Critical Hit Chance: 16.00%
Attacks per Second: 1.80
--------
Requires: Level 33, 39 Dex, 29 Int
--------
Sockets: S
--------
Item Level: 35
--------
Adds 1 to 20 Lightning Damage (rune)
--------
{ Implicit Modifier }
Ambushing Hits with this weapon inflict Bleeding
--------
{ Fractured Prefix Modifier "Polished" (Tier: 7) \u2014 Damage, Physical, Attack }
Adds 6(6-9) to 11(11-16) Physical Damage
{ Prefix Modifier "Crackling" (Tier: 7) \u2014 Damage, Elemental, Lightning, Attack }
Adds 1(1-2) to 45(36-52) Lightning Damage
{ Prefix Modifier "Heavy" (Tier: 8) \u2014 Damage, Physical, Attack }
40(40-49)% increased Physical Damage
{ Suffix Modifier "of the Brawler" (Tier: 5) }
Causes 35(31-40)% increased Stun Buildup
--------
Fractured Item`,
};
