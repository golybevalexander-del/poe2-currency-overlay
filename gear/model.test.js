'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../renderer/gear-model');
const totals = (values = {}) => ({ ...Object.fromEntries(M.METRICS.map((key) => [key, 0])), ...values });

function parsed(category, stats = [], extra = {}) {
  return {
    info: { name: 'Test item', refName: category === 'Flask' ? 'Ultimate Life Flask' : 'Test base', tags: [] },
    rawText: `Item Class: ${category}\nRarity: Rare\nTest item\nTest base\n--------\nItem Level: 80`,
    rarity: 'Rare', category,
    statsByType: stats.map(([ref, value, type = 'explicit']) => ({
      stat: { ref }, type, sources: [{ contributes: Number.isFinite(value) ? { value } : undefined, modifier: { info: { type } } }],
    })), unknownModifiers: [], ...extra,
  };
}
const item = (category, stats, extra) => M.fromParsed(parsed(category, stats, extra));
function setup(rows) {
  let loadout = M.empty(), items = {};
  for (const [slot, value] of Object.entries(rows)) {
    items[slot] = value;
    loadout.slots[slot] = { state: 'saved', rawText: value.rawText, savedAt: 123 };
  }
  return { loadout, items };
}

test('one contribution per physical parser source; combined, negative, implicit/socket and max resistances stay separate', () => {
  const helmet = item('Helmet', [
    ['#% to Fire and Cold Resistances', 15, 'implicit'],
    ['#% to all Elemental Resistances', 10],
    ['#% to Chaos Resistance', -17, 'fractured'],
    ['#% to Lightning Resistance', 12, 'rune'],
    ['#% to all Maximum Elemental Resistances', 2, 'crafted'],
    ['#% increased Rarity of Items found', 20, 'desecrated'],
    ['#% to Fire Resistance', 999, 'pseudo'],
  ]);
  const { loadout, items } = setup({ helmet });
  const out = M.calculate(loadout, items);
  assert.deepEqual(out.totals, totals({ fire: 25, cold: 25, lightning: 22, chaos: -17, rarity: 20 }));
  assert.deepEqual(out.maximum, totals({ fire: 2, cold: 2, lightning: 2 }));
  assert.equal(out.slots.helmet.lines.length, 6);
  assert.equal(out.partial, true);
});

test('conditional, flask/charm and bonded effects never enter always-on totals', () => {
  const { loadout, items } = setup({
    helmet: item('Helmet', [['#% to Fire Resistance while on Low Life', 40], ['Bonded: #% to Maximum Cold Resistance', 1]]),
    lifeFlask: item('Flask', [['#% to all Elemental Resistances', 30]]),
    charm1: item('Charm', [['#% increased Rarity of Items found', 50]]),
  });
  const out = M.calculate(loadout, items);
  assert.deepEqual(out.totals, totals());
  assert.equal(out.conditions.length, 4);
  assert.ok(out.conditions.some((c) => c.ref.includes('Low Life')));
});

test('ring effects scale each contribution once, explain adjustments and reconcile per-slot totals', () => {
  const { loadout, items } = setup({
    belt: item('Belt', [['#% increased bonuses gained from Equipped Rings', 80]]),
    ringLeft: item('Ring', [['#% to Fire Resistance', 30], ['#% increased Rarity of Items found', 20]]),
    ringRight: item('Ring', [['#% to Cold Resistance', -10]]),
  });
  const out = M.calculate(loadout, items);
  assert.equal(out.totals.fire, 54);
  assert.equal(out.totals.cold, -18);
  assert.equal(out.totals.rarity, 36);
  assert.equal(out.slots.ringLeft.adjustments[0].sources[0].slot, 'belt');
  for (const metric of M.METRICS) {
    assert.equal(out.totals[metric], Object.values(out.slots).reduce((sum, slot) => sum + slot.totals[metric], 0));
  }
});

test('exclusive rarity rules suppress other rarity but not resistances; conflicts are explicitly incomplete', () => {
  const exclusive = '#% increased Rarity of Items found\nYour other Modifiers to Rarity of Items found do not apply';
  const state = setup({
    body: item('Body Armour', [[exclusive, 50]]),
    ringLeft: item('Ring', [['#% increased Rarity of Items found', 30], ['#% to Fire Resistance', 20]]),
  });
  let out = M.calculate(state.loadout, state.items);
  assert.equal(out.totals.rarity, 50);
  assert.equal(out.totals.fire, 20);
  assert.ok(out.slots.ringLeft.adjustments.some((c) => c.code === 'gear.adjust.rarity'));
  assert.equal(out.slots.ringLeft.lines.find((c) => c.metrics.includes('rarity')).value, 0);
  state.items.body = item('Body Armour', [['You cannot increase the Rarity of Items found']]);
  out = M.calculate(state.loadout, state.items);
  assert.equal(out.totals.rarity, 0);
  assert.ok(out.incomplete.includes('rarity'));
  state.items.body = item('Body Armour', [[exclusive, 50]]);
  state.loadout.slots.gloves = { state: 'saved', rawText: state.items.body.rawText, savedAt: 123 };
  state.items.gloves = item('Gloves', [[exclusive, 100]]);
  out = M.calculate(state.loadout, state.items);
  assert.equal(out.totals.rarity, 0);
  assert.ok(out.incomplete.includes('rarity'));
});

test('unknowns and unsupported interactions are never silently reported as exact', () => {
  const { loadout, items } = setup({ helmet: item('Helmet', [
    ['Your Maximum Resistances are #%', 80], ['#% to all Elemental Resistances per Rune in your Equipment', 5],
    ['#% to Chaos Resistance per Socket filled', 6],
  ], { unknownModifiers: [{ text: 'Unknown translated stat' }] }) });
  const out = M.calculate(loadout, items);
  assert.equal(out.totals.chaos, 0);
  assert.equal(out.warnings.length, 4);
  assert.deepEqual(out.incomplete, M.METRICS);
});

test('weapon sets exclude inactive items and missing data, and reject incompatible off-hands without silent replacement', () => {
  const state = setup({
    weaponI: item('Two Hand Sword', [['#% to Fire Resistance', 10]]),
    weaponII: item('One Hand Mace', [['#% to Cold Resistance', 30]]),
    offhandII: item('Shield', [['#% to Fire Resistance', 20]]),
  });
  assert.equal(M.calculate(state.loadout, state.items).totals.fire, 10);
  state.loadout.activeSet = 'II';
  assert.deepEqual(M.calculate(state.loadout, state.items).totals, totals({ fire: 20, cold: 30 }));
  const incoming = item('Two Hand Sword', [['#% to Chaos Resistance', 40]]);
  assert.throws(() => M.proposal(state.loadout, state.items, [{ slot: 'weaponII', item: incoming }]), /weapon_conflict/);
  const reviewed = M.proposal(state.loadout, state.items, [{ slot: 'weaponII', item: incoming }], ['offhandII']);
  assert.equal(reviewed.loadout.slots.offhandII.state, 'empty');
  assert.equal(state.loadout.slots.offhandII.state, 'saved');
  assert.equal(reviewed.after.totals.chaos, 40);
  const bow = setup({ weaponI: item('Bow', []), offhandI: item('Quiver', []) });
  assert.equal(M.conflicts(bow.loadout, bow.items).length, 0);
  bow.loadout.slots.weaponI = { state: 'empty' };
  delete bow.items.weaponI;
  assert.equal(M.conflicts(bow.loadout, bow.items).length, 1);
});

test('batch slot assignment is explicit, validated and atomic; empty differs from missing', () => {
  const base = M.empty(), ring = item('Ring', [['#% to Fire Resistance', 10]]);
  assert.deepEqual(M.destinations(ring), ['ringLeft', 'ringRight']);
  assert.throws(() => M.proposal(base, {}, [{ slot: '', item: ring }]), /slot/);
  assert.throws(() => M.proposal(base, {}, [{ slot: 'helmet', item: ring }]), /slot/);
  assert.throws(() => M.proposal(base, {}, [{ slot: 'ringLeft', item: ring }, { slot: 'ringLeft', item: ring }]), /duplicate/);
  assert.equal(base.slots.ringLeft.state, 'missing');
  const next = M.proposal(base, {}, [{ slot: 'ringLeft', item: ring }, { slot: 'ringRight', item: ring }], [], 456);
  assert.equal(next.after.totals.fire, 20);
  assert.equal(next.loadout.slots.ringRight.savedAt, 456);
  next.loadout.slots.helmet = { state: 'empty' };
  assert.ok(!M.calculate(next.loadout, next.items).missing.includes('helmet'));
  assert.ok(M.calculate(next.loadout, next.items).missing.includes('body'));
  assert.throws(() => M.validate({ ...next.loadout, activeSet: 'III' }), /invalid_loadout/);
  assert.throws(() => M.validate({ ...next.loadout, slots: { ...next.loadout.slots, backpack: { state: 'saved' } } }), /invalid_loadout/);
});

test('complete pasted blocks split in all supported parser languages and invalid input fails safely', () => {
  const blocks = M.splitBlocks('Item Class: Rings\nRarity: Rare\nA\nRing\n--------\n+10% to Fire Resistance\n\nItem Class: Helmets\nRarity: Rare\nB\nHelmet\n--------\n+20% to Cold Resistance');
  assert.equal(blocks.length, 2);
  assert.equal(M.splitBlocks("Classe d'objet: Anneaux\nRareté: Rare\nA\nB").length, 1);
  assert.throws(() => M.splitBlocks('not an item'), /item_text/);
  assert.throws(() => M.fromParsed(parsed('Currency')), /not_equipment/);
  const flask = item('Flask', [], { info: { name: 'Unique flask', refName: 'Unique flask',
    unique: { base: 'Ultimate Mana Flask' }, tags: [] } });
  assert.deepEqual(M.destinations(flask), ['manaFlask']);
});

test('known empty slots are complete while hidden modifiers and chained jewellery effects stay under review', () => {
  const loadout = M.empty();
  for (const record of Object.values(loadout.slots)) record.state = 'empty';
  assert.equal(M.calculate(loadout, {}).partial, false);
  const helm = item('Helmet', [], { isVeiled: true });
  assert.ok(helm.warnings.some((w) => w.code === 'gear.warning.unrevealed'));
  const state = setup({
    belt: item('Belt', [['#% increased bonuses gained from Equipped Rings', 50]]),
    ringLeft: item('Ring', [['#% increased bonuses gained from right Equipped Ring', 20]]),
    ringRight: item('Ring', [['#% to Fire Resistance', 30]]),
  });
  const out = M.calculate(state.loadout, state.items);
  assert.ok(out.warnings.some((w) => w.code === 'gear.warning.interaction'));
  assert.ok(out.incomplete.includes('fire'));
});

test('attributes expand combined bonuses and keep percentage increases separate from flat values', () => {
  const { loadout, items } = setup({
    belt: item('Belt', [['#% increased bonuses gained from Equipped Rings', 50]]),
    body: item('Body Armour', [['# to all Attributes', 10], ['# to Strength and Dexterity', 4]]),
    ringLeft: item('Ring', [['# to Strength', 8], ['#% increased Attributes', 6]]),
    helmet: item('Helmet', [['# to Strength while on Low Life', 40], ['#% increased Strength Requirement', 30]]),
  });
  const result = M.calculate(loadout, items);
  assert.equal(result.totals.strength, 26);
  assert.equal(result.totals.dexterity, 14);
  assert.equal(result.totals.intelligence, 10);
  assert.equal(result.totals.strengthIncrease, 9);
  assert.equal(result.totals.dexterityIncrease, 9);
  assert.equal(result.totals.intelligenceIncrease, 9);
  assert.deepEqual(result.conditions[0].metrics, ['strength']);
  assert.deepEqual(result.incomplete, []);
});

test('resources preserve flat, percentage and regeneration units without deriving character totals', () => {
  const { loadout, items } = setup({
    amulet: item('Amulet', [['# to maximum Life', 80], ['#% increased maximum Life', 10],
      ['# to maximum Mana', 30], ['#% increased maximum Mana', 20],
      ['# Life Regeneration per second', 3.7], ['Regenerate #% of Life per second', 2],
      ['#% increased Mana Regeneration Rate', 15]]),
    charm6: item('Charm', [['# to maximum Mana', 50]]),
  });
  const result = M.calculate(loadout, items);
  assert.equal(result.totals.life, 80);
  assert.equal(result.totals.lifeIncrease, 10);
  assert.equal(result.totals.mana, 30);
  assert.equal(result.totals.manaIncrease, 20);
  assert.equal(result.totals.lifeRegen, 3.7);
  assert.equal(result.totals.lifeRegenPercent, 2);
  assert.equal(result.totals.manaRegenRate, 15);
  assert.ok(result.conditions.some((line) => line.slot === 'charm6'));
});

test('displayed item defences count local modifiers once and retain global bonuses separately', () => {
  const { loadout, items } = setup({
    body: item('Body Armour', [['# to Armour', 103], ['#% increased Armour', 54]], { armourAR: 574 }),
    ringLeft: item('Ring', [['#% increased Armour', 20], ['# to maximum Energy Shield', 10]]),
    offhandI: item('Shield', [['#% increased Block chance', 50]], { armourBLOCK: 30, armourAR: 100 }),
  });
  const result = M.calculate(loadout, items);
  assert.equal(result.totals.armour, 674);
  assert.equal(result.totals.armourFlat, 0);
  assert.equal(result.totals.armourIncrease, 20);
  assert.equal(result.totals.energyShieldFlat, 10);
  assert.equal(result.totals.block, 30);
  assert.equal(result.totals.blockIncrease, 0);
  assert.equal(items.body.otherModifiers.filter((line) => line.includedInProperties).length, 2);
  assert.deepEqual(result.incomplete, []);
});

test('older snapshots acquire three missing charm slots while preserving saved assignments', () => {
  const old = M.empty();
  old.slots.ringLeft = { state: 'saved', rawText: 'Item Class: Rings\nRarity: Rare\nSaved\nGold Ring', savedAt: 123 };
  for (const slot of ['charm4', 'charm5', 'charm6']) delete old.slots[slot];
  const migrated = M.validate(old);
  assert.deepEqual(migrated.slots.ringLeft, old.slots.ringLeft);
  for (const slot of ['charm4', 'charm5', 'charm6']) assert.equal(migrated.slots[slot].state, 'missing');
  assert.deepEqual(M.destinations(item('Charm', [])), ['charm1', 'charm2', 'charm3', 'charm4', 'charm5', 'charm6']);
});

test('canonical global stat identity stays global on armour and warning scope follows the affected attribute', () => {
  const source = parsed('Helmet', [['#% increased Armour', 20], ['# to Strength per Level', 2]], { armourAR: 100 });
  source.statsByType[0].stat.id = 'physical_damage_reduction_rating_+%';
  const helmet = M.fromParsed(source), state = setup({ helmet });
  const result = M.calculate(state.loadout, state.items);
  assert.equal(result.totals.armour, 100);
  assert.equal(result.totals.armourIncrease, 20);
  assert.deepEqual(result.incomplete, ['strength']);
});

test('on-kill recovery keeps flat and percentage units separate from regeneration and special kill conditions', () => {
  const { loadout, items } = setup({
    ringLeft: item('Ring', [['Gain # Life per enemy killed', 12], ['Gain # Mana per enemy killed', 8],
      ['Recover #% of maximum Life on Kill', 2], ['Recover #% of maximum Mana on Kill', 3],
      ['# Life Regeneration per second', 4], ['#% increased Life and Mana Regeneration Rate', 15]]),
    helmet: item('Helmet', [['Recover # Mana when you Kill an Enemy with a Critical Hit', 25],
      ['# Life Regeneration per second while moving', 6],
      ['Recover #% of maximum Life on Killing a Poisoned Enemy', 5]]),
  });
  const result = M.calculate(loadout, items);
  assert.equal(result.totals.lifeOnKill, 12);
  assert.equal(result.totals.manaOnKill, 8);
  assert.equal(result.totals.lifeOnKillPercent, 2);
  assert.equal(result.totals.manaOnKillPercent, 3);
  assert.equal(result.totals.lifeRegen, 4);
  assert.equal(result.totals.lifeRegenRate, 15);
  assert.equal(result.totals.manaRegenRate, 15);
  assert.ok(result.conditions.some((line) => line.metrics.includes('manaOnKill') && line.value === 25));
  assert.ok(result.conditions.some((line) => line.metrics.includes('lifeOnKillPercent') && line.value === 5));
  assert.deepEqual(result.conditions.find((line) => line.ref.includes('per second while moving')).metrics, ['lifeRegen']);
  assert.deepEqual(result.incomplete, []);
});

test('skill-level scopes remain separate and never contribute to attributes with requirement names', () => {
  const { loadout, items } = setup({
    weaponI: item('Wand', [['# to Level of all Skills', 1], ['# to Level of all Spell Skills', 3],
      ['# to Level of all Fire Spell Skills', 2], ['# to Level of all Skills with a Strength requirement', 1]]),
    weaponII: item('Wand', [['# to Level of all Skills', 10]]),
    amulet: item('Amulet', [['# to Level of all Minion Skills', 2], ['Bonded: # to Level of all Attack Skills', 1]]),
  });
  const result = M.calculate(loadout, items);
  assert.equal(result.totals.skillAll, 1);
  assert.equal(result.totals.skillSpell, 3);
  assert.equal(result.totals.skillFireSpell, 2);
  assert.equal(result.totals.skillStrength, 1);
  assert.equal(result.totals.skillMinion, 2);
  assert.equal(result.totals.skillAttack, 0);
  assert.equal(result.totals.strength, 0);
  assert.ok(result.conditions.some((line) => line.metrics.includes('skillAttack')));
  assert.deepEqual(result.incomplete, []);
});
