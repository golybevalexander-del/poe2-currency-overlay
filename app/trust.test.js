'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { isAppFrame, protectNavigation, appHandler } = require('./trust');
const documentUrl = 'file:///application/renderer/index.html';

function application() {
  const contents = new EventEmitter();
  contents.isDestroyed = () => false;
  contents.mainFrame = { url: documentUrl };
  contents.setWindowOpenHandler = (handler) => { contents.popup = handler; };
  return contents;
}

test('only the current main frame of the bundled document can invoke application handlers', () => {
  const contents = application();
  const handlers = new Map();
  const register = appHandler({ handle: (name, fn) => handlers.set(name, fn) }, () => ({ webContents: contents }), documentUrl);
  let calls = 0;
  register('sample', (_event, value) => { calls++; return value; });
  const invoke = handlers.get('sample');
  const event = { sender: contents, senderFrame: contents.mainFrame };
  assert.equal(invoke(event, 'saved'), 'saved');
  assert.equal(calls, 1);
  for (const other of [
    { ...event, sender: application() },
    { ...event, senderFrame: { url: documentUrl } },
    { ...event, senderFrame: null },
  ]) assert.throws(() => invoke(other), /application window/);
  contents.mainFrame.url = 'https://example.invalid/';
  assert.throws(() => invoke(event), /application window/);
  assert.equal(calls, 1);
  contents.mainFrame.url = documentUrl + '?theme=default#gear';
  assert.equal(isAppFrame(contents.mainFrame, contents, documentUrl), true);
  contents.isDestroyed = () => true;
  assert.equal(isAppFrame(contents.mainFrame, contents, documentUrl), false);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.doesNotMatch(main, /^ipcMain\.handle\(/m, 'invoke registrations must use the shared frame guard');
});

test('local window navigation permits its document only and denies new windows', () => {
  const contents = application();
  protectNavigation(contents, documentUrl);
  for (const channel of ['will-navigate', 'will-redirect']) {
    for (const url of ['https://example.invalid/', 'file:///other/index.html']) {
      let blocked = false;
      contents.emit(channel, { preventDefault: () => { blocked = true; } }, url);
      assert.equal(blocked, true);
    }
    let blocked = false;
    contents.emit(channel, { preventDefault: () => { blocked = true; } }, { url: documentUrl + '#gear' });
    assert.equal(blocked, false);
  }
  assert.deepEqual(contents.popup(), { action: 'deny' });
});

test('preload exposes its bridge only to the window-specific bundled document', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  for (const [url, argv, expected] of [
    [documentUrl, [`--poe2-app-document=${encodeURIComponent(documentUrl)}`], true],
    [documentUrl + '#gear', [`--poe2-app-document=${encodeURIComponent(documentUrl)}`], true],
    ['https://example.invalid/', [`--poe2-app-document=${encodeURIComponent(documentUrl)}`], false],
    ['file:///other/index.html', [`--poe2-app-document=${encodeURIComponent(documentUrl)}`], false],
    [documentUrl, [], false],
  ]) {
    let exposed = false;
    const electron = {
      contextBridge: { exposeInMainWorld: () => { exposed = true; } },
      ipcRenderer: { sendSync: () => 'en' },
    };
    vm.runInNewContext(source, {
      require: (name) => { assert.equal(name, 'electron'); return electron; },
      process: { argv, env: {}, platform: 'test' },
      window: { location: { href: url } },
    });
    assert.equal(exposed, expected);
  }
});
