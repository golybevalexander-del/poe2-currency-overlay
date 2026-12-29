'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createPreviewFiles } = require('./preview-files');

test('previews use separate private directories without overwriting existing predictable paths', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overlay-preview-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const prior = path.join(root, 'poe2-overlay-preview', '0');
  fs.mkdirSync(prior, { recursive: true });
  const sentinel = path.join(prior, 'stash-panel.png');
  fs.writeFileSync(sentinel, 'existing file');
  const first = createPreviewFiles(root, Buffer.from('first image'), true);
  const second = createPreviewFiles(root, Buffer.from('second image'), false);
  assert.notEqual(first.directory, second.directory);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'existing file');
  assert.equal(fs.readFileSync(first.image, 'utf8'), 'first image');
  assert.match(fs.readFileSync(first.viewer, 'utf8'), /src="stash-panel.png"/);
  if (process.platform !== 'win32') {
    assert.equal(fs.statSync(first.directory).mode & 0o077, 0);
    assert.equal(fs.statSync(first.image).mode & 0o077, 0);
  }
  first.cleanup();
  assert.equal(fs.existsSync(first.directory), false);
  assert.equal(fs.existsSync(second.viewer), true);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'existing file');
  second.cleanup();
});
