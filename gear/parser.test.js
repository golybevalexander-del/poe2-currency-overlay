'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('esbuild');
const M = require('../renderer/gear-model');
const reported = require('./fixtures/reported-items');
const totals = (values = {}) => ({ ...Object.fromEntries(M.METRICS.map((key) => [key, 0])), ...values });

async function parser() {
  const root = path.resolve(__dirname, '..');
  const bundle = await build({
    entryPoints: [path.join(root, 'renderer', 'item', 'ee2-entry.ts')],
    bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022',
    alias: { '@': path.join(root, 'renderer', 'vendor', 'ee2', 'src') },
    define: { 'import.meta.env.BASE_URL': JSON.stringify('ee2://root/') },
  });
  const data = path.join(root, 'renderer', 'vendor', 'ee2', 'data');
  const context = {
    window: {}, TextEncoder, TextDecoder, performance, console,
    fetch: async (url) => {
      const request = new URL(url);
      assert.equal(request.protocol, 'ee2:');
      const file = path.resolve(data, request.pathname.replace(/^\/data\//, ''));
      assert.ok(file.startsWith(data + path.sep));
      return new Response(await fs.readFile(file));
    },
  };
  vm.runInNewContext(bundle.outputFiles[0].text, context);
  await context.window.EE2.init('en');
  return context.window.EE2;
}

test('real parser feeds combined, socket, conditional and exclusive rarity sources to Gear exactly once', async () => {
  const ee2 = await parser();
  const text = [
    'Item Class: Helmets', 'Rarity: Rare', 'Test helmet', 'Rusted Greathelm', '--------', 'Sockets: S S',
    '--------', 'Item Level: 82', '--------', '+12% to Fire Resistance (rune)',
    '--------', '+10% to all Elemental Resistances (implicit)',
    '--------', '+20% to Cold and Lightning Resistances', '-17% to Chaos Resistance',
    '+40% to Fire Resistance while on Low Life',
  ].join('\n');
  const parsed = ee2.parse(text);
  assert.equal(parsed.ok, true, parsed.error);
  const helmet = M.fromParsed(parsed.item), loadout = M.empty();
  loadout.slots.helmet = { state: 'saved', rawText: text, savedAt: 123 };
  let total = M.calculate(loadout, { helmet });
  assert.deepEqual(total.totals, totals({ fire: 22, cold: 30, lightning: 30, chaos: -17 }));
  assert.equal(total.conditions.length, 1);
  assert.deepEqual(total.incomplete, []);
  const repeated = ee2.parse(text.replace('-17% to Chaos Resistance', '-17% to Chaos Resistance\n+7% to Chaos Resistance'));
  assert.equal(repeated.ok, true, repeated.error);
  assert.equal(M.fromParsed(repeated.item).contributions.filter((c) => c.metrics.includes('chaos')).reduce((n, c) => n + c.value, 0), -10);
  const bodyText = [
    'Item Class: Body Armours', 'Rarity: Unique', "Greed's Embrace", 'Vaal Cuirass', '--------', 'Item Level: 82',
    '--------', '100% increased Rarity of Items found', 'Your other Modifiers to Rarity of Items found do not apply',
  ].join('\n');
  const bodyParsed = ee2.parse(bodyText);
  assert.equal(bodyParsed.ok, true, bodyParsed.error);
  assert.ok(M.fromParsed(bodyParsed.item).contributions.some((c) => c.exclusiveRarity),
    JSON.stringify({ category: bodyParsed.item.category, refs: bodyParsed.item.statsByType.map((s) => s.stat.ref), unknown: bodyParsed.item.unknownModifiers }));
});

test('relevant text omitted by parser sections is surfaced and full-release off-hand categories are supported', async () => {
  const ee2 = await parser();
  for (const [base, category] of [['Aureate Targe', 'Targe'], ['Blacksteel Crest Shield', 'CrestShield']]) {
    const text = `Item Class: Shields\nRarity: Normal\n${base}\n--------\nItem Level: 82`;
    const result = ee2.parse(text);
    assert.equal(result.ok, true, result.error);
    const item = M.fromParsed(result.item);
    assert.equal(item.category, category);
    assert.deepEqual(M.destinations(item), ['offhandI', 'offhandII']);
  }
  const parsed = ee2.parse('Item Class: Helmets\nRarity: Normal\nRusted Greathelm\n--------\nItem Level: 82');
  assert.equal(parsed.ok, true, parsed.error);
  parsed.item.rawText += '\n--------\n+99% to Fire Resistance from a future system';
  const item = M.fromParsed(parsed.item);
  assert.ok(item.warnings.some((w) => w.ref.includes('future system')));
});

test('reported four-item loadout recognizes every modifier without fractured-status false alarms', async () => {
  const ee2 = await parser(), items = {}, loadout = M.empty();
  for (const [key, slot] of [['amulet', 'amulet'], ['ring', 'ringRight'], ['body', 'body'], ['dagger', 'weaponI']]) {
    const result = ee2.parse(reported[key]);
    assert.equal(result.ok, true, `${key}: ${result.error}`);
    assert.deepEqual(JSON.parse(JSON.stringify(result.item.unknownModifiers)), [], key);
    if (key === 'body' || key === 'dagger') assert.equal(result.item.isFractured, true, key);
    items[slot] = M.fromParsed(result.item);
    loadout.slots[slot] = { state: 'saved', rawText: reported[key], savedAt: 123 };
    assert.deepEqual(items[slot].warnings, [], key);
    assert.equal(items[slot].otherModifiers.length, { amulet: 0, ring: 2, body: 3, dagger: 6 }[key], `${key}: other recognized modifiers`);
  }
  assert.equal(items.amulet.name, 'Beryl Crimson Amulet of Plunder');
  assert.ok(items.amulet.contributions.some((mod) => mod.text === '3.7(2-4) Life Regeneration per second' && mod.kind === 'implicit'));
  assert.ok(items.weaponI.otherModifiers.some((mod) => mod.text === 'Adds 1 to 20 Lightning Damage' && mod.kind === 'rune'));
  assert.ok(items.weaponI.otherModifiers.some((mod) => mod.text === 'Adds 6(6-9) to 11(11-16) Physical Damage' && mod.kind === 'fractured'));
  assert.ok(items.ringRight.otherModifiers.some((mod) => mod.text === 'Adds 1 to 5(4-6) Lightning damage to Attacks'));
  const total = M.calculate(loadout, items);
  assert.deepEqual({ ...total.totals, lifeRegen: Number(total.totals.lifeRegen.toFixed(2)) },
    totals({ fire: 21, cold: 14, lightning: 15, chaos: 10, rarity: 7, mana: 12, lifeRegen: 15.6, dexterity: 6, armour: 574 }));
  assert.deepEqual(total.incomplete, []);
  assert.equal(total.partial, true);
});

test('unique defence headers are available to Gear without changing Price Check property fields', async () => {
  const ee2 = await parser();
  const result = ee2.parse('Item Class: Body Armours\nRarity: Unique\nGreed\'s Embrace\nVaal Cuirass\n--------\nArmour: 500 (augmented)\n--------\nItem Level: 80\n--------\n50% increased Armour');
  assert.equal(result.ok, true, result.error);
  assert.equal(result.item.armourAR, undefined);
  assert.equal(result.item.equipmentProperties.armour, 500);
  const body = M.fromParsed(result.item), loadout = M.empty();
  loadout.slots.body = { state: 'saved', rawText: result.item.rawText, savedAt: 1 };
  const calculated = M.calculate(loadout, { body });
  assert.equal(calculated.totals.armour, 500);
  assert.equal(calculated.totals.armourIncrease, 0);
});

test('fractured footer is recognized in every bundled language, without hiding other unknown text', async () => {
  const ee2 = await parser();
  for (const language of ['en', 'ru', 'de', 'fr', 'es', 'pt']) {
    await ee2.init(language);
    const file = path.join(__dirname, '..', 'renderer', 'vendor', 'ee2', 'data', language, 'client_strings.js');
    const dictionary = new Function((await fs.readFile(file, 'utf8')).replace('export default', 'return'))();
    const base = ee2.itemByRef('ITEM', 'Full Plate')[0].name;
    const text = `${dictionary.ITEM_CLASS}Body Armours\n${dictionary.RARITY}${dictionary.RARITY_NORMAL}\n${base}\n--------\n${dictionary.FRACTURED_ITEM}`;
    const result = ee2.parse(text);
    assert.equal(result.ok, true, `${language}: ${result.error}`);
    assert.equal(result.item.isFractured, true, language);
    assert.deepEqual(JSON.parse(JSON.stringify(result.item.unknownModifiers)), [], language);
  }
  await ee2.init('en');
  const result = ee2.parse(`${reported.body}\n--------\nUnrecognized modifier from a future system`);
  assert.equal(result.ok, true, result.error);
  assert.ok(result.item.unknownModifiers.some((mod) => mod.text === 'Unrecognized modifier from a future system'));
  assert.ok(M.fromParsed(result.item).warnings.some((warning) => warning.code === 'gear.warning.unknown'));
});

test('flask usage instructions are help, not modifiers; adjacent unknown effects still need review', async () => {
  const ee2 = await parser();
  const help = 'Right click to drink. Can only hold charges while in belt. Refill at Wells or by killing monsters.';
  const flask = [
    'Item Class: Life Flasks', 'Rarity: Magic', 'Opaque Colossal Life Flask of the Medic',
    '--------', 'Requires: Level 30', '--------', 'Item Level: 35',
    '--------', '{ Prefix Modifier "Opaque" (Tier: 4) }',
    '44(41-45)% increased Amount Recovered',
    '{ Suffix Modifier "of the Medic" (Tier: 5) }',
    '24(21-25)% Chance to gain a charge when you kill an enemy',
    '--------',
  ].join('\n');
  for (const footer of [help, help.replaceAll('. ', '.\n')]) {
    const result = ee2.parse(`${flask}\n${footer}`);
    assert.equal(result.ok, true, result.error);
    const item = M.fromParsed(result.item);
    assert.deepEqual(JSON.parse(JSON.stringify(result.item.unknownModifiers)), []);
    assert.deepEqual(item.warnings, []);
    assert.equal(item.otherModifiers.length, 2);
    assert.ok(item.otherModifiers.some((mod) => mod.text === '44(41-45)% increased Amount Recovered'));
    assert.ok(item.otherModifiers.some((mod) => mod.text === '24(21-25)% Chance to gain a charge when you kill an enemy'));
  }
  const mixed = ee2.parse(`${flask}\n${help}\nUnrecognized future flask modifier`);
  assert.equal(mixed.ok, true, mixed.error);
  assert.deepEqual(JSON.parse(JSON.stringify(mixed.item.unknownModifiers)), [
    { type: 'explicit', text: 'Unrecognized future flask modifier' },
  ]);
  assert.ok(M.fromParsed(mixed.item).warnings.some((w) => w.code === 'gear.warning.unknown'));
});

test('real copied recovery and skill-level lines route to resources and utility with exact scopes', async () => {
  const ee2 = await parser(), loadout = M.empty(), items = {};
  const sources = {
    amulet: [
      'Item Class: Amulets', 'Rarity: Rare', 'Recovery test', 'Gold Amulet', '--------', 'Item Level: 80',
      '--------', 'Gain 12 Life per enemy killed', 'Gain 8 Mana per enemy killed',
      'Recover 2% of maximum Life on Kill', 'Recover 3% of maximum Mana on Kill',
      '15% increased Life and Mana Regeneration Rate',
    ].join('\n'),
    weaponI: [
      'Item Class: Wands', 'Rarity: Rare', 'Skill-level test', 'Dueling Wand', '--------', 'Item Level: 80',
      '--------', '+1 to Level of all Skills', '+3 to Level of all Spell Skills', '+2 to Level of all Fire Spell Skills',
    ].join('\n'),
  };
  for (const [slot, text] of Object.entries(sources)) {
    const result = ee2.parse(text);
    assert.equal(result.ok, true, result.error);
    assert.deepEqual(JSON.parse(JSON.stringify(result.item.unknownModifiers)), []);
    items[slot] = M.fromParsed(result.item);
    assert.deepEqual(items[slot].warnings, []);
    loadout.slots[slot] = { state: 'saved', rawText: text, savedAt: 123 };
  }
  const result = M.calculate(loadout, items);
  assert.equal(result.totals.lifeOnKill, 12);
  assert.equal(result.totals.manaOnKill, 8);
  assert.equal(result.totals.lifeOnKillPercent, 2);
  assert.equal(result.totals.manaOnKillPercent, 3);
  assert.equal(result.totals.lifeRegen, 0);
  assert.equal(result.totals.lifeRegenRate, 15);
  assert.equal(result.totals.manaRegenRate, 15);
  assert.equal(result.totals.skillAll, 1);
  assert.equal(result.totals.skillSpell, 3);
  assert.equal(result.totals.skillFireSpell, 2);
});
