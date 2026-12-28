'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { GearStore } = require('./store');
const M = require('../renderer/gear-model');

test('saved equipment survives a fresh store, preserves raw text/states and rejects invalid replacements', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gear-store-test-'));
  try {
    const store = new GearStore(dir), loadout = await store.read();
    loadout.activeSet = 'II';
    loadout.slots.helmet = { state: 'empty' };
    loadout.slots.ringLeft = { state: 'saved', savedAt: 100, rawText: 'Item Class: Rings\nRarity: Rare\nA\nGold Ring' };
    await store.save(loadout);
    assert.deepEqual(await new GearStore(dir).read(), loadout);
    assert.throws(() => store.save({ ...loadout, activeSet: 'bad' }), /invalid_loadout/);
    assert.deepEqual(await store.read(), loadout);
    await fs.writeFile(store.file, '{broken');
    await assert.rejects(() => store.read(), /Could not read/);
    assert.equal(await fs.readFile(store.file, 'utf8'), '{broken');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('failed writes reject without replacing the prior data', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gear-store-test-'));
  try {
    const store = new GearStore(dir), initial = M.empty();
    await store.save(initial);
    await fs.mkdir(`${store.file}.tmp`);
    const update = M.empty(); update.slots.helmet.state = 'empty';
    await assert.rejects(() => store.save(update));
    assert.deepEqual(await store.read(), initial);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('existing three-charm files load as six slots and save the sixth charm on restart', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'gear-store-test-'));
  try {
    const store = new GearStore(dir), old = M.empty();
    old.slots.ringLeft = { state: 'saved', savedAt: 123, rawText: 'Item Class: Rings\nRarity: Normal\nGold Ring' };
    for (const key of ['charm4', 'charm5', 'charm6']) delete old.slots[key];
    const original = JSON.stringify(old);
    await fs.writeFile(store.file, original);
    const loaded = await store.read();
    assert.equal(loaded.slots.charm6.state, 'missing');
    assert.equal(await fs.readFile(store.file, 'utf8'), original);
    loaded.slots.charm6 = { state: 'saved', savedAt: 456, rawText: 'Item Class: Charms\nRarity: Normal\nGolden Charm' };
    await store.save(loaded);
    const restored = await new GearStore(dir).read();
    assert.deepEqual(restored.slots.charm6, loaded.slots.charm6);
    assert.deepEqual(restored.slots.ringLeft, old.slots.ringLeft);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
