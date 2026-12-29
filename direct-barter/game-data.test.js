'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('esbuild');
const root = path.resolve(__dirname, '..');

async function parser() {
  const result = await build({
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
  vm.runInNewContext(result.outputFiles[0].text, context);
  return context.window.EE2;
}

test('full-release parser recognizes Holy Longsword, traps and new 1.0.1 inventory', async () => {
  const ee2 = await parser();
  await ee2.init('en');
  const holy = ee2.parse([
    'Item Class: Two Hand Swords', 'Rarity: Rare', 'Glyph Stinger', 'Holy Longsword',
    '--------', 'Quality: +20% (augmented)', 'Physical Damage: 323-536 (augmented)',
    'Critical Hit Chance: 5.00%', 'Attacks per Second: 1.25',
    '--------', 'Requires: Level 75, 53 (augmented) Str, 37 (augmented) Dex',
    '--------', 'Sockets: S S ', '--------', 'Item Level: 82',
    '--------', '36% increased Physical Damage (rune)',
    '--------', '{ Implicit Modifier }', 'Purifies on Killing Blow',
    '--------', '{ Prefix Modifier "Tyrannical" (Tier: 2) \u2014 Damage, Physical, Attack }',
    '165(155-169)% increased Physical Damage',
    '{ Prefix Modifier "Mercenary\'s" (Tier: 5) \u2014 Damage, Physical, Attack }',
    '40(35-44)% increased Physical Damage', '+80(73-97) to Accuracy Rating',
    '{ Desecrated Prefix Modifier "Kurgal\'s" (Tier: 1) \u2014 Damage }',
    'Channelling Skills deal 88(86-99)% increased Damage',
    '{ Suffix Modifier "of the Vampire" (Tier: 1) \u2014 Life, Physical, Attack }',
    'Leeches 9.32(9-9.9)% of Physical Damage as Life',
    '{ Suffix Modifier "of the Skilled" (Tier: 2) }',
    '30% reduced Attribute Requirements',
    '{ Crafted Suffix Modifier "of the Essence" (Tier: 1) \u2014 Attack }',
    '+3 to Level of all Attack Skills',
  ].join('\n'));
  assert.equal(holy.ok, true, holy.error);
  assert.equal(ee2.tradeCategory(holy.item.category), 'weapon.twosword');
  assert.equal(holy.item.info.refName, 'Holy Longsword');
  assert.equal(holy.item.augmentSockets.current, 2);
  assert.ok(holy.item.statsByType.some((s) => s.stat.ref === '#% increased Physical Damage'));

  const trap = ee2.parse('Item Class: Traps\nRarity: Normal\nClockwork Trap\n--------\nItem Level: 82');
  assert.equal(trap.ok, true, trap.error);
  assert.equal(ee2.tradeCategory(trap.item.category), 'weapon.trap');
  for (const [ns, names] of [
    ['ITEM', ['Enriched Crimson Amulet', 'Enriched Bloodstone Amulet', 'Bat Idol',
      'Essence of the Sanguar', 'Bloodbound Essence', 'Sanguar Resin', 'Sanguar Thread', 'Sanguar Oil']],
    ['GEM', ['Toxic Residue', 'Scattered Fragments']],
    ['UNIQUE', ['Goldshaper', 'Gatecrasher', "Zalatl's Ire"]],
  ]) {
    for (const name of names) {
      assert.ok(ee2.itemByRef(ns, name)?.length, `${ns}: ${name}`);
      assert.ok(ee2.itemsSearch(name, 100).some((i) => i.refName === name), `picker: ${name}`);
    }
  }
});

test('grouped stat lookup and all localized indexes load without losing ordinary stats', async () => {
  const ee2 = await parser();
  for (const lang of ['en', 'ru', 'pt', 'de', 'fr', 'es']) {
    await ee2.init(lang);
    assert.ok(ee2.itemByRef('ITEM', 'Holy Longsword')?.length, lang);
    assert.ok(ee2.statByRef('#% increased Evasion Rating'), `${lang}: grouped ref`);
    assert.ok(ee2.statByRef('#% increased Physical Damage'), `${lang}: ordinary ref`);
  }
});

test('renamed league currencies price with the current catalog ID, not an old trade tag', async () => {
  const source = await fs.readFile(path.join(root, 'renderer', 'item', 'item-tab.js'), 'utf8');
  const start = source.indexOf('  function currencyTagFor(');
  const end = source.indexOf('  const cel =', start);
  const context = {
    CURRENCY_SKIP: new Set(['exalted']),
    CX_BY_NAME: new Map([['sanguar resin', 'sanguar-resin'], ['exalted orb', 'exalted']]),
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start, end), context);
  assert.equal(context.currencyTagFor({ refName: 'Sanguar Resin', name: 'Localized name', tradeTag: 'crimson-copper' }), 'sanguar-resin');
  assert.equal(context.currencyTagFor({ refName: 'Exalted Orb', tradeTag: 'exalted' }), null);
  assert.equal(context.currencyTagFor({ refName: 'Unknown' }), null);
  assert.equal(context.currencyTagFor({ refName: 'Sanguar Resin' }, null, true), null);
});
