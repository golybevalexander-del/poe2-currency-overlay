'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const data = path.join(root, 'renderer', 'vendor', 'ee2', 'data');

test('artwork lookup uses exact namespace identities and refuses ambiguous or traversal paths', async () => {
  const { artworkLookup, imagePath, fallbackCategory } = await import('../scripts/item-artwork.mjs');
  const lookup = artworkLookup({
    base: { name: 'Same name', visual_identity: { dds_file: 'Art/base.dds' } },
    ambiguous1: { name: 'Ambiguous', visual_identity: { dds_file: 'Art/first.dds' } },
    ambiguous2: { name: 'Ambiguous', visual_identity: { dds_file: 'Art/second.dds' } },
    gem: { name: 'Skill', visual_identity: { dds_file: 'Art/gem.dds' } },
  }, {
    skill: { base_item: { id: 'gem', display_name: 'Skill' } },
  }, {
    unique: { name: 'Same name', is_alternate_art: false, visual_identity: { dds_file: 'Art/unique.dds' } },
  });
  assert.equal(lookup({ namespace: 'ITEM', refName: 'Same name' }), 'Art/base.webp');
  assert.equal(lookup({ namespace: 'UNIQUE', refName: 'Same name' }), 'Art/unique.webp');
  assert.equal(lookup({ namespace: 'GEM', refName: 'Skill' }), 'Art/gem.webp');
  assert.equal(lookup({ namespace: 'ITEM', refName: 'Ambiguous' }), null);
  assert.equal(lookup({ namespace: 'ITEM', refName: 'same name' }), null);
  assert.equal(imagePath('Art/../../outside.dds'), null);
  assert.equal(fallbackCategory({ unique: { base: 'Unknown base' } }, []), 'Item');
});

test('all bundled items have usable artwork and exact replacements exist in the shared offline catalog', async () => {
  const files = new Set();
  for (const language of ['en', 'ru', 'de', 'fr', 'es', 'pt']) {
    const items = (await fs.readFile(path.join(data, language, 'items.ndjson'), 'utf8')).trim().split('\n').map(JSON.parse);
    for (const item of items) {
      assert.match(item.icon, /^(?:https:\/\/web\.poecdn\.com\/gen\/image\/|ee2:\/\/root\/data\/artwork\/)/,
        `${language}: ${item.namespace} ${item.refName}`);
      if (!item.icon.startsWith('ee2:')) continue;
      const url = new URL(item.icon);
      const file = path.resolve(data, decodeURIComponent(url.pathname.slice('/data/'.length)));
      assert.ok(file.startsWith(data + path.sep));
      files.add(file);
      assert.equal(!!item.iconFallback, url.pathname.includes('/fallback/'), item.refName);
    }
    const dagger = items.find((item) => item.namespace === 'ITEM' && item.refName === 'Engraved Knife');
    assert.ok(dagger.icon.endsWith('/Daggers/Basetypes/Dagger06.webp'));
    assert.equal(dagger.iconFallback, undefined);
    const fallback = items.find((item) => item.iconFallback);
    assert.ok(fallback, 'Unresolved exact images must be represented honestly');
  }
  for (const file of files) {
    const bytes = await fs.readFile(file);
    if (file.endsWith('.webp')) {
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', file);
      assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', file);
    } else {
      const svg = bytes.toString('utf8');
      assert.match(svg, /exact artwork unavailable/);
      assert.doesNotMatch(svg, /<script|(?:href|src)\s*=/);
    }
  }
});
