'use strict';
const { app, BrowserWindow, ipcMain, protocol } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { BarterService } = require('../direct-barter/service');
const { options, PAYMENTS } = require('../direct-barter/movers');
const model = require('../renderer/market-movers-model');
const snapshot = require('../direct-barter/movers-categories.json');
protocol.registerSchemesAsPrivileged([{ scheme: 'ee2', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);
if (process.env.MOVERS_SCREENSHOTS) app.disableHardwareAcceleration();
let queries = 0, league = 'Standard', settings = model.defaults(), hold = false, fault = false, win;
const pending = [], endHour = Math.floor(Date.now() / 3600000) * 3600;
const targets = snapshot.categories[0].sections[0].items.map((item) => item.id)
  .filter((id) => !PAYMENTS.some((payment) => payment.id === id)).slice(0, 15);
targets.push('Metadata/Items/Gems/SkillGemUncut8', 'Metadata/Items/Gems/SkillGemUncut18', 'Metadata/UnknownExchangeItem');
const service = new BarterService({
  async hour(hour) {
    const markets = [];
    for (const lg of ['Standard', 'Other']) for (const payment of PAYMENTS) {
      targets.forEach((target, i) => markets.push({
        league: lg, market_id: `${payment.id}|${target}`, market_pair: [payment.id, target],
        volume_traded: { [payment.id]: 1, [target]: (i + 1) * (hour >= endHour - 3 * 3600 ? 2 : 1) }
      }));
      if (payment.key !== 'exalted') markets.push({
        league: lg, market_id: `${payment.id}|${PAYMENTS[0].id}`, market_pair: [payment.id, PAYMENTS[0].id],
        volume_traded: { [payment.id]: 1, [PAYMENTS[0].id]: hour >= endHour - 3 * 3600 ? 2000 : 1000 }
      });
    }
    return { hour, fetchedAt: Date.now(), markets };
  },
  async prune() {}
}, { fetchImpl: async () => ({ ok: true, json: async () => [] }) });
ipcMain.handle('movers-fixture-options', () => ({ ...options, settings }));
ipcMain.handle('movers-fixture-save', (_e, value) => (settings = model.settings(value, options.categories)));
ipcMain.handle('movers-fixture-query', async () => {
  queries++; const requestedLeague = league;
  if (hold) await new Promise((resolve) => pending.push(resolve));
  if (fault) return { error: 'fixture unavailable' };
  return service.movers({ league: requestedLeague });
});
async function waitFor(fn, description) {
  const end = Date.now() + 30000;
  while (Date.now() < end) { if (await fn()) return; await delay(30); }
  throw new Error(`Timed out: ${description}`);
}
app.whenReady().then(async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'market-movers-'));
  app.setPath('userData', directory);
  const dataRoot = path.resolve(__dirname, '..', 'renderer', 'vendor', 'ee2', 'data');
  protocol.handle('ee2', async (request) => {
    const relative = decodeURIComponent(new URL(request.url).pathname.replace(/^\/data\//, ''));
    const file = path.resolve(dataRoot, relative);
    if (!file.startsWith(dataRoot + path.sep)) return new Response('forbidden', { status: 403 });
    return new Response(await fs.readFile(file), { headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  try {
    win = new BrowserWindow({ show: false, width: 1000, height: 900, webPreferences: {
      preload: path.join(__dirname, 'fixtures', 'market-movers-preload.js'),
      contextIsolation: true, nodeIntegration: false, offscreen: !!process.env.MOVERS_SCREENSHOTS
    } });
    await win.loadFile(path.join(__dirname, 'fixtures', 'market-movers.html'));
    const js = (code) => win.webContents.executeJavaScript(code);
    const ready = () => js(`!!document.getElementById('movers-refresh') && !document.getElementById('movers-refresh').disabled`);
    const screenshot = async (name) => {
      if (process.env.MOVERS_SCREENSHOTS) await fs.writeFile(path.join(process.env.MOVERS_SCREENSHOTS, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    assert.equal(queries, 0, 'No startup downloader');
    await js('window.MarketMovers.refresh()');
    assert.equal(queries, 0, 'Global refresh does not initialize an unopened tab');
    await js('window.MarketMovers.render()'); await waitFor(ready, 'initial load');
    assert.deepEqual(await js(`Array.from(document.getElementById('movers-levels').options).map(o=>o.value)`), ['all', '1-5', '6-10', '11-15', '16-20']);
    assert.deepEqual(await js(`Array.from(document.querySelectorAll('.mm-table thead tr')).map(r=>r.cells.length)`), [6, 6, 6]);
    assert.deepEqual(await js(`Array.from(document.querySelectorAll('.mm-table tbody')).map(b=>b.rows.length)`), [10, 10, 10]);
    await js(`document.getElementById('movers-filter').value='Exalted';document.getElementById('movers-filter').dispatchEvent(new Event('input'))`);
    assert.ok(await js(`document.getElementById('movers-pay-divine').textContent.includes('Exalted Orb')`));
    await js(`document.getElementById('movers-filter').value='';document.getElementById('movers-filter').dispatchEvent(new Event('input'))`);
    for (let mask = 0; mask < 8; mask++) {
      await js(`for(const [i,key] of ['exalted','chaos','divine'].entries()){const e=document.querySelector('[data-payment="'+key+'"]');if(e.checked!==Boolean(${mask}&(1<<i)))e.click();}`);
      assert.equal(await js(`document.querySelectorAll('.mm-card').length`), mask.toString(2).replace(/0/g, '').length);
    }
    await js(`const e=document.querySelector('[data-currency="exalted"][data-budget="max"]');e.value='12500';e.dispatchEvent(new Event('change'))`);
    await waitFor(() => settings.budgets.exalted.max === 12500, 'native budget persistence');
    assert.deepEqual(settings.budgets.divine, { min: 1, max: 5 });
    await js(`document.querySelector('[data-payment="exalted"]').click();document.querySelector('[data-payment="exalted"]').click()`);
    assert.equal(await js(`document.querySelector('[data-currency="exalted"][data-budget="max"]').value`), '12500');
    await js(`document.getElementById('movers-categories').click()`);
    assert.ok(await js(`(()=>{const r=document.getElementById('movers-picker').getBoundingClientRect();return Math.abs(r.left+r.width/2-innerWidth/2)<2&&Math.abs(r.top+r.height/2-innerHeight/2)<2;})()`), 'Category dialog stays centered despite the app CSS reset');
    await js(`document.querySelector('[data-focus-key="category-1"]').click();document.querySelector('[data-focus-key="section-1-0"]').click()`);
    assert.ok(await js(`document.querySelector('[data-focus-key="parent-1"]').indeterminate`));
    await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
    assert.equal(await js(`document.getElementById('movers-picker').open`), false);
    assert.equal(settings.sections, null, 'Cancel does not persist draft changes');
    await js(`document.getElementById('movers-filter').value='Unc';document.getElementById('movers-filter').dispatchEvent(new Event('input'));document.getElementById('movers-levels').value='16-20';document.getElementById('movers-levels').dispatchEvent(new Event('change'))`);
    assert.equal(await js(`document.querySelectorAll('.mm-name').length`), 3, 'One matching level-18 gem in each payment list');
    assert.ok(await js(`Array.from(document.querySelectorAll('.mm-name')).every(e=>e.textContent.includes('Level 18'))`));
    await js(`document.getElementById('movers-levels').value='all';document.getElementById('movers-levels').dispatchEvent(new Event('change'));document.getElementById('movers-filter').value='';document.getElementById('movers-filter').dispatchEvent(new Event('input'))`);
    hold = true; const before = queries;
    await js(`void window.MarketMovers.refresh();void window.MarketMovers.refresh();void window.MarketMovers.refresh()`);
    await waitFor(() => pending.length === 1, 'held refresh');
    assert.equal(queries, before + 1, 'Refreshes coalesce');
    league = 'Other'; hold = false; win.webContents.send('movers-fixture-league');
    await waitFor(() => js(`document.getElementById('movers-context').textContent.startsWith('Other')`), 'new league');
    pending.splice(0).forEach((resolve) => resolve());
    await delay(100);
    assert.ok(await js(`document.getElementById('movers-context').textContent.startsWith('Other')`), 'Old league cannot overwrite new one');
    fault = true; await js('window.MarketMovers.refresh()');
    assert.ok(await js(`document.getElementById('movers-status').textContent.includes('fixture unavailable')`));
    assert.equal(await js(`document.querySelectorAll('.mm-card').length`), 0);
    fault = false; await js('window.MarketMovers.refresh()');
    assert.equal(await js(`document.querySelectorAll('.mm-card').length`), 3);
    win.setSize(500, 850); await delay(100);
    assert.ok(await js(`document.getElementById('movers-root').scrollWidth<=document.getElementById('movers-root').clientWidth+1`), 'Narrow layout confines horizontal scrolling to tables');
    win.setSize(1000, 900); await delay(100); await screenshot('market-movers');
    await js(`document.getElementById('movers-categories').click()`); await screenshot('market-movers-categories');
    await js('window.MarketMovers.deactivate()');
    assert.equal(await js(`document.getElementById('movers-picker').open`), false);
    console.log('PASS Market Movers UI: lazy loading, six columns, all currency combinations, native budgets, categories, gem levels, persistence, refresh/league races and error recovery.');
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
    await fs.rm(directory, { recursive: true, force: true });
  }
}).then(() => app.exit(0)).catch((err) => { console.error(err); app.exit(1); });
