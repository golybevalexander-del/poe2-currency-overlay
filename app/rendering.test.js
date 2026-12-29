'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function helpers(file, marker, replacement, window) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  assert.ok(source.includes(marker));
  const t = (key) => key;
  window.t = t;
  vm.runInNewContext(source.replace(marker, replacement), { window, t, setTimeout, clearTimeout });
  return window;
}

test('listing prices render finite numeric values and reject markup-shaped amounts', () => {
  const window = helpers('renderer/item/item-ui.js', 'window.ItemUI = { render,',
    'window.ItemUI = { priceHtml, render,', {});
  assert.match(window.ItemUI.priceHtml({ amount: 12.5, currency: 'divine' }), /^12\.5 /);
  assert.match(window.ItemUI.priceHtml({ amount: '2', currency: 'chaos' }), /^2 /);
  for (const amount of ['<b>sample</b>', Infinity, {}, '', -1]) {
    assert.match(window.ItemUI.priceHtml({ amount, currency: 'chaos' }), /unpriced/);
  }
});

test('Net Worth escapes feed-provided icon attributes and unit labels', () => {
  const window = helpers('renderer/stash/networth-ui.js', 'window.NetWorth = { render,',
    'window.NetWorth = { unit, render,', {
      currencyIconsOn: () => true,
      currencyIconUrl: () => 'https://example.invalid/icon" data-sample="value',
    });
  const html = window.NetWorth.unit('<b>sample</b>', 'exalted');
  assert.match(html, /icon&quot; data-sample=&quot;value/);
  assert.match(html, /&lt;b&gt;sample&lt;\/b&gt;/);
  assert.doesNotMatch(html, /" data-sample="/);
  assert.doesNotMatch(html, /<b>/);
});
