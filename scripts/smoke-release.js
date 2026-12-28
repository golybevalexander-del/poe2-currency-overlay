'use strict';
// Exercise the real entry point without reading or changing the user's profile.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

async function waitFor(fn, label, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const value = await fn();
    if (value) return value;
    await delay(150);
  }
  throw new Error(`Timed out: ${label}`);
}

async function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map(), listeners = new Map();
  let sequence = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) {
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id);
      clearTimeout(request.timer);
      if (message.error) request.reject(new Error(JSON.stringify(message.error)));
      else request.resolve(message.result);
    } else {
      const listener = listeners.get(message.method);
      if (listener) { listeners.delete(message.method); listener(message.params); }
    }
  });
  return {
    send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Inspector timeout: ${method}`)); }, 90000);
        pending.set(id, { resolve, reject, timer });
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
    once(method) { return new Promise((resolve) => listeners.set(method, resolve)); },
    close() { socket.close(); },
  };
}

async function main() {
  const root = path.resolve(__dirname, '..');
  const gearTest = process.argv.includes('--gear');
  const executable = process.argv.slice(2).find((arg) => arg !== '--gear');
  const exe = path.resolve(executable || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe'));
  const packaged = !!executable;
  const requireBase = packaged
    ? path.join(path.dirname(exe), 'resources', 'app.asar', 'package.json')
    : path.join(root, 'package.json');
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'poe2-release-smoke-'));
  const port = await freePort();
  const args = [`--inspect-brk=127.0.0.1:${port}`];
  if (!packaged) args.push(root);
  const child = spawn(exe, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let exited = false, output = '', client;
  child.once('exit', () => { exited = true; });
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  const deadline = setTimeout(() => {
    if (!exited) spawnSync('powershell.exe', ['-NoProfile', '-Command', `Stop-Process -Id ${child.pid} -Force -ErrorAction SilentlyContinue`]);
  }, 180000);
  try {
    const target = await waitFor(async () => {
      if (exited) throw new Error(`Application exited before startup:\n${output}`);
      try { return (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json())[0]; }
      catch (err) { if (err.cause?.code === 'ECONNREFUSED') return null; throw err; }
    }, 'main-process inspector');
    client = await connect(target.webSocketDebuggerUrl);
    const paused = client.once('Debugger.paused');
    await client.send('Debugger.enable');
    await client.send('Runtime.runIfWaitingForDebugger');
    const frame = (await paused).callFrames[0];
    const injection = await client.send('Debugger.evaluateOnCallFrame', {
      callFrameId: frame.callFrameId,
      expression: `globalThis.__releaseSmokeRequire = process.getBuiltinModule('module').createRequire(${JSON.stringify(requireBase)});
        globalThis.__releaseSmokeElectron = __releaseSmokeRequire('electron');
        __releaseSmokeElectron.app.setPath('appData', ${JSON.stringify(profile)});
        globalThis.__releaseSmokeErrors = [];
        globalThis.__releaseSmokeWindows = [];
        __releaseSmokeElectron.app.on('browser-window-created', (_event, win) => __releaseSmokeWindows.push(win));
        __releaseSmokeElectron.app.on('web-contents-created', (_event, c) => {
          c.on('preload-error', (_event, _file, err) => __releaseSmokeErrors.push(String(err)));
          c.on('render-process-gone', (_event, details) => __releaseSmokeErrors.push(details.reason));
          c.on('console-message', (_event, details) => {
            if (details.level === 'error' && /Uncaught|Cannot find module/.test(details.message)) __releaseSmokeErrors.push(details.message);
          });
        });`,
    });
    assert.ok(!injection.exceptionDetails, JSON.stringify(injection.exceptionDetails));
    await client.send('Debugger.resume');
    const evaluate = async (expression) => {
      const result = await client.send('Runtime.evaluate', {
        expression: `globalThis.__releaseSmokePending = (async () => (${expression}))()`,
        awaitPromise: true, returnByValue: true,
      });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const renderer = (code) => evaluate(`(async () => {
      const win = __releaseSmokeWindows.find(w => !w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));
      return win ? await win.webContents.executeJavaScript(${JSON.stringify(code)}) : null;
    })()`);
    await waitFor(() => renderer(`!!window.ItemTab && !!window.DirectBarter && typeof window.openNetWorthSettings === 'function' &&
      document.getElementById('league-select').options.length > 1`), 'full renderer and league setup');
    assert.equal(await evaluate(`__releaseSmokeElectron.app.getPath('userData')`), path.join(profile, 'POE2 Direct Barter Fork'));
    assert.equal(await evaluate(`typeof __releaseSmokeRequire('uiohook-napi').uIOhook.keyTap`), 'function');
    assert.equal(await evaluate(`typeof __releaseSmokeRequire('koffi').load`), 'function');
    assert.equal(await evaluate(`__releaseSmokeRequire('./renderer/game-data.json').gameVersion`), '1.0.1');
    const version = await renderer('window.api.getAppVersion()');
    assert.equal(version, require('../package.json').version);
    assert.equal(await renderer('window.RELEASE_NOTES[0].version'), version);
    assert.ok(await renderer(`Array.from(document.getElementById('league-select').options).some(o=>o.value==='Conquerors of Wraeclast')`));
    const item = await renderer(`(async () => { await window.EE2.init('en');
      const result=window.EE2.parse('Item Class: Two Hand Swords\\nRarity: Rare\\nGlyph Stinger\\nHoly Longsword\\n--------\\nItem Level: 82');
      return result.ok ? {name:result.item.info.refName, category:window.EE2.tradeCategory(result.item.category)} : result;
    })()`);
    assert.deepEqual(item, { name: 'Holy Longsword', category: 'weapon.twosword' });
    const missing = await renderer(`['Bat Idol','Enriched Crimson Amulet','Essence of the Sanguar','Bloodbound Essence']
      .filter(name=>!window.EE2.itemByRef('ITEM',name)?.length)`);
    assert.deepEqual(missing, []);
    let historical = null;
    if (gearTest) {
      await require('./smoke-gear')({ renderer, evaluate, waitFor });
    } else {
      historical = await renderer(`window.api.directBarter({hours:3,selectedId:'Metadata/Items/SoulCores/IdolBat'}).then(r=>({
      error:r.error, league:r.league, covered:r.coveredHours?.length,
      source:r.source, rows:r.rows?.length,
      isolated:r.rows?.every(row=>row.records.every(record=>record.market.league===r.league))
    }))`);
    assert.ok(!historical.error, historical.error);
    assert.equal(historical.league, 'Conquerors of Wraeclast');
    assert.ok(historical.covered > 0, 'No requested historical hours were available');
    assert.equal(historical.isolated, true);
    }
    await renderer(`document.getElementById('notes-modal').classList.add('hidden');
      document.getElementById('settings').classList.add('hidden');
      document.getElementById('btn-settings').click(); true`);
    assert.ok(await renderer(`getComputedStyle(document.getElementById('settings')).display === 'flex' &&
      document.querySelector('[data-i18n="fork.release.compatibility"]').getBoundingClientRect().height > 0 &&
      document.querySelector('[data-i18n="fork.release.compatibility"]').textContent.includes('1.0.1')`));
    if (process.env.RELEASE_SMOKE_SCREENSHOT) {
      await evaluate(`(() => { __releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html')).showInactive(); return true; })()`);
      await renderer('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
      await evaluate(`(async () => { const win=__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));
        const image=await win.webContents.capturePage();
        __releaseSmokeRequire('node:fs').writeFileSync(${JSON.stringify(process.env.RELEASE_SMOKE_SCREENSHOT)},image.toPNG()); })()`);
    }
    assert.deepEqual(await evaluate('__releaseSmokeErrors'), []);
    await evaluate('(() => { setTimeout(()=>__releaseSmokeElectron.app.exit(0),100); return true; })()');
    client.close();
    client = null;
    await waitFor(() => exited, 'application exit', 15000);
    console.log(JSON.stringify({ status: 'PASS', packaged, version, item, historical, isolatedProfile: true, startupErrors: [] }));
  } finally {
    clearTimeout(deadline);
    if (client) client.close();
    if (!exited) spawnSync('powershell.exe', ['-NoProfile', '-Command', `Stop-Process -Id ${child.pid} -Force -ErrorAction SilentlyContinue`]);
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}

main().catch((err) => { console.error(err.stack); process.exitCode = 1; });
