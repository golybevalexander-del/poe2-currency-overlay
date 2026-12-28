'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');

module.exports = async function ({ renderer: js, evaluate, waitFor }) {
  const copied = (category, base, mods, name = 'Test equipment') => [
    `Item Class: ${category}`, 'Rarity: Rare', name, base, '--------', 'Item Level: 82', '--------', ...mods,
  ].join('\n');
  const ring = copied('Rings', 'Gold Ring', ['+30% to Fire Resistance', '20% increased Rarity of Items found']);
  const right = copied('Rings', 'Gold Ring', ['-10% to Cold Resistance', '+5% to Maximum Cold Resistance'], 'Other ring');
  const belt = copied('Belts', 'Heavy Belt', ['80% increased bonuses gained from Equipped Rings']);
  const helmet = copied('Helmets', 'Rusted Greathelm', ['+10% to all Elemental Resistances',
    '+40% to Fire Resistance while on Low Life', '12% increased Rarity of Items found when on Low Life']);
  const sword = copied('Two Hand Swords', 'Holy Longsword', ['+20% to Chaos Resistance']);
  const shield = copied('Shields', 'Splintered Tower Shield', ['+15% to Cold Resistance']);
  const assign = async (index, slot) => js(`(() => { const s=document.querySelector('[data-review-index="${index}"]'); s.value=${JSON.stringify(slot)}; s.dispatchEvent(new Event('change')); return true; })()`);
  const click = (id) => js(`document.getElementById(${JSON.stringify(id)}).click(); true`);
  const save = async () => {
    assert.equal(await js(`document.getElementById('gear-confirm').disabled`), false);
    await click('gear-confirm');
    await waitFor(() => js(`!document.querySelector('.gear-review') && document.getElementById('gear-notice').textContent.includes('saved locally')`), 'gear save');
  };
  const cancel = () => js(`Array.from(document.querySelectorAll('.gear-review button')).find(b=>b.textContent==='Cancel').click();true`);
  const category = async (value) => js(`(() => {const el=document.getElementById('gear-category');
    el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change'));return true;})()`);
  const categoryFor = (metric) => ({
    rarity: 'utility', movementSpeed: 'utility', spirit: 'utility', skillAll: 'utility', skillSpell: 'utility', skillFireSpell: 'utility',
    strength: 'attributes', dexterity: 'attributes', intelligence: 'attributes',
    mana: 'resources', life: 'resources', lifeRegen: 'resources', manaRegen: 'resources',
    lifeOnKill: 'resources', manaOnKill: 'resources', lifeOnKillPercent: 'resources', manaOnKillPercent: 'resources',
    lifeRegenRate: 'resources', manaRegenRate: 'resources',
    armour: 'defences', evasion: 'defences', energyShield: 'defences', runicWard: 'defences', block: 'defences',
  }[metric] || 'resistances');
  const containedTiles = async () => {
    assert.ok(await js(`Array.from(document.querySelectorAll('.gear-stat-tile')).every(tile=>{
      const box=tile.getBoundingClientRect();
      return Array.from(tile.querySelectorAll('.gear-source-tag')).every(tag=>{
        const rect=tag.getBoundingClientRect();
        return rect.left>=box.left && rect.right<=box.right && rect.top>=box.top && rect.bottom<=box.bottom;
      });
    })`), 'Contribution tags must stay inside their stat tile');
  };
  const checkTag = async (metric, slot, value, maximum = false) => {
    await category(categoryFor(metric));
    const id = `gear-${maximum ? 'max-' : ''}source-${metric}-${slot}`;
    const result = await js(`(() => {
      const tag=document.getElementById(${JSON.stringify(id)}), slot=document.getElementById(${JSON.stringify(`gear-slot-${slot}`)});
      if(!tag || !slot) return null;
      return {value:Number(tag.dataset.value),text:tag.textContent,
        tagColor:getComputedStyle(tag,'::before').backgroundColor,
        slotColor:getComputedStyle(slot,'::after').backgroundColor};
    })()`);
    assert.ok(result, `Missing contribution tag ${id}`);
    assert.equal(result.value, value, id);
    assert.equal(result.tagColor, result.slotColor, `${id}: slot/tag colours must match`);
    assert.notEqual(result.tagColor, 'rgba(0, 0, 0, 0)', `${id}: missing colour`);
    await containedTiles();
  };
  await js(`document.getElementById('notes-modal').classList.add('hidden');
    document.getElementById('settings').classList.add('hidden'); document.getElementById('tab-gear').click(); true`);
  await waitFor(() => js(`!!document.getElementById('gear-slot-helmet')`), 'Gear initial load');
  assert.equal(await js(`document.querySelector('.gear-status').title`), 'Partial totals');
  assert.equal(await js(`document.querySelector('.gear-import').open`), false);
  assert.equal(await js(`document.querySelector('.gear').lastElementChild.classList.contains('gear-import')`), true);
  assert.equal(await js(`document.querySelector('.gear-inspector').parentElement.classList.contains('gear-right')`), true);
  await click('gear-bulk-toggle');
  assert.equal(await js(`document.querySelector('.gear-import').hidden`), false);
  assert.equal(await js(`document.activeElement.id`), 'gear-import-text');
  await click('gear-bulk-toggle');
  assert.equal(await js(`document.querySelector('.gear-import').hidden`), true);
  await click('gear-slot-ringLeft');
  assert.equal(await js(`document.getElementById('gear-paste-selected').textContent`), 'Paste item');
  assert.equal(await js(`document.getElementById('gear-paste-selected').getAttribute('aria-label')`), 'Paste into Left ring');

  // Use the real document paste route, not a second import implementation.
  await js(`(() => { const d=new DataTransfer(); d.setData('text/plain',${JSON.stringify(ring)});
    document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true})); return true; })()`);
  await waitFor(() => js(`!!document.getElementById('gear-confirm')`), 'keyboard paste review');
  assert.equal(await js(`!!document.querySelector('[data-review-index="0"]')`), false);
  assert.equal(await js(`document.querySelector('.gear-destination').textContent`), 'Destination: Left ring');
  assert.equal(await js(`document.getElementById('gear-confirm').disabled`), false);
  assert.equal(await js(`document.querySelector('.gear-import').open`), false);
  assert.equal(await js(`window.api.getGearLoadout().then(l=>l.slots.ringLeft.state)`), 'missing');
  // Changing the selected card after pasting cannot retarget the pending review.
  await click('gear-slot-ringRight');
  assert.equal(await js(`document.querySelector('.gear-destination').textContent`), 'Destination: Left ring');
  await save();
  assert.ok(await js(`document.getElementById('gear-total-fire').textContent.includes('+30%')`));
  assert.equal(await js(`window.api.getGearLoadout().then(l=>l.slots.ringRight.state)`), 'missing');
  await js(`window.CharacterGear.capture(${JSON.stringify(ring)})`);
  assert.equal(await js(`document.querySelector('.gear-destination').textContent`), 'Destination: Right ring');
  assert.equal(await js(`!!document.querySelector('[data-review-index]')`), false);
  await cancel();
  await click('gear-slot-weaponII');
  await js(`window.CharacterGear.capture(${JSON.stringify(sword)})`);
  assert.equal(await js(`document.querySelector('.gear-destination').textContent`), 'Destination: Weapon II');
  assert.equal(await js(`document.getElementById('gear-confirm').disabled`), false);
  await cancel();
  await click('gear-slot-charm2');
  await js(`window.CharacterGear.capture('Item Class: Charms\\nRarity: Normal\\nGolden Charm\\n--------\\nItem Level: 80')`);
  assert.equal(await js(`document.querySelector('.gear-destination').textContent`), 'Destination: Charm 2');
  await cancel();
  await click('gear-slot-body');
  await js(`window.CharacterGear.capture(${JSON.stringify(ring)})`);
  assert.equal(await js(`document.getElementById('gear-confirm').disabled`), true);
  assert.ok(await js(`document.querySelector('.gear-review').textContent.includes('does not fit Body armour')`));
  assert.equal(await js(`window.api.getGearLoadout().then(l=>l.slots.body.state)`), 'missing');
  await cancel();
  // The explicitly secondary bulk flow still asks for an ambiguous single item.
  await js(`document.getElementById('gear-import-text').value=${JSON.stringify(ring)};
    document.getElementById('gear-import-text').dispatchEvent(new Event('input'));
    Array.from(document.querySelectorAll('.gear-import button')).find(b=>b.textContent==='Review pasted items').click();true`);
  await waitFor(() => js(`!!document.querySelector('[data-review-index="0"]')`), 'single item in explicit bulk flow');
  assert.equal(await js(`document.querySelector('[data-review-index="0"]').value`), '');
  assert.equal(await js(`document.getElementById('gear-confirm').disabled`), true);
  await cancel();

  await js(`window.CharacterGear.capture(${JSON.stringify(`${belt}\n\n${right}`)})`);
  assert.equal(await js(`document.querySelector('[data-review-index="0"]').value`), 'belt');
  await assign(1, 'ringRight'); await save();
  assert.ok(await js(`document.getElementById('gear-total-fire').textContent.includes('+54%')`));
  assert.ok(await js(`document.getElementById('gear-total-cold').textContent.includes('-18%')`));
  assert.ok(await js(`document.getElementById('gear-total-max-cold').textContent.includes('+9%')`));
  await checkTag('fire', 'ringLeft', 54);
  await checkTag('cold', 'ringRight', -18);
  await checkTag('cold', 'ringRight', 9, true);
  assert.equal(await js(`document.querySelectorAll('.gear-summary button button').length`), 0);
  await click('gear-total-fire');
  assert.equal(await js(`document.getElementById('gear-slot-ringLeft').classList.contains('gear-contributor')`), true);
  await click('gear-slot-ringLeft');
  assert.ok(await js(`document.querySelector('.gear-inspector').textContent.includes('Equipped-item bonus')`));

  await click('gear-slot-helmet');
  await js(`window.CharacterGear.capture(${JSON.stringify(helmet)})`); await save();
  assert.ok(await js(`document.getElementById('gear-total-fire').textContent.includes('+64%')`));
  await click('gear-total-fire');
  assert.ok(await js(`document.getElementById('gear-breakdown-fire').textContent.includes('Low Life')`));
  await click('gear-total-fire');
  await click('gear-slot-weaponI');
  await js(`window.CharacterGear.capture(${JSON.stringify(sword)})`); await save();
  assert.ok(await js(`document.getElementById('gear-total-chaos').textContent.includes('+20%')`));
  await checkTag('chaos', 'weaponI', 20);
  await js(`document.getElementById('gear-active-set').value='II';document.getElementById('gear-active-set').dispatchEvent(new Event('change')); true`);
  await waitFor(() => js(`window.api.getGearLoadout().then(l=>l.activeSet==='II')`), 'persist set II');
  assert.ok(await js(`document.getElementById('gear-total-chaos').textContent.includes('0%')`));
  assert.equal(await js(`!!document.getElementById('gear-source-chaos-weaponI')`), false);
  await js(`document.getElementById('gear-active-set').value='I';document.getElementById('gear-active-set').dispatchEvent(new Event('change')); true`);
  await waitFor(() => js(`window.api.getGearLoadout().then(l=>l.activeSet==='I')`), 'restore set I');

  await click('gear-slot-offhandI');
  await js(`window.CharacterGear.capture(${JSON.stringify(shield)})`);
  assert.equal(await js(`document.getElementById('gear-confirm').disabled`), true);
  assert.ok(await js(`document.querySelector('.gear-review').textContent.includes('Incompatible')`));
  await js(`document.querySelector('[data-clear-slot="weaponI"]').click(); true`); await save();
  assert.equal(await js(`window.api.getGearLoadout().then(l=>l.slots.weaponI.state)`), 'empty');

  // Replacement shows the delta and remains uncommitted until Save.
  const replacement = copied('Rings', 'Gold Ring', ['+50% to Fire Resistance']);
  await click('gear-slot-ringLeft');
  await js(`window.CharacterGear.capture(${JSON.stringify(replacement)})`);
  assert.ok(await js(`document.querySelector('.gear-review').textContent.includes('Replaces the saved item')`));
  assert.ok(await js(`document.querySelector('.gear-review').textContent.includes('+64% -> +100%')`));
  assert.ok((await js(`window.api.getGearLoadout().then(l=>l.slots.ringLeft.rawText)`)).includes('+30%'));
  await evaluate(`(() => {const fs=__releaseSmokeRequire('node:fs'),path=__releaseSmokeRequire('node:path');
    fs.mkdirSync(path.join(__releaseSmokeElectron.app.getPath('userData'),'gear-loadout.json.tmp'));return true;})()`);
  await click('gear-confirm');
  await waitFor(() => js(`document.getElementById('gear-notice').textContent.includes('Could not save equipment') &&
    !document.getElementById('gear-confirm').disabled`), 'visible save error and retry');
  assert.ok((await js(`window.api.getGearLoadout().then(l=>l.slots.ringLeft.rawText)`)).includes('+30%'));
  await evaluate(`(() => {const fs=__releaseSmokeRequire('node:fs'),path=__releaseSmokeRequire('node:path');
    fs.rmdirSync(path.join(__releaseSmokeElectron.app.getPath('userData'),'gear-loadout.json.tmp'));return true;})()`);
  await save();

  // One malformed item must not damage the rest of the batch or saved loadout.
  const malformed = 'Item Class: Helmets\nRarity: Rare\nBroken\nUnrecognized test base\n--------\nItem Level: 82';
  await js(`window.CharacterGear.capture(${JSON.stringify(`${ring}\n\n${malformed}`)})`);
  assert.equal(await js(`document.getElementById('gear-confirm').disabled`), true);
  assert.ok(await js(`document.querySelector('.gear-review').textContent.includes('Could not parse item 2')`));
  await js(`Array.from(document.querySelectorAll('.gear-review button')).find(b=>b.textContent==='Cancel').click(); true`);
  assert.ok((await js(`window.api.getGearLoadout().then(l=>l.slots.ringLeft.rawText)`)).includes('+50%'));

  await click('gear-slot-charm1'); await click('gear-mark-empty');
  await waitFor(() => js(`window.api.getGearLoadout().then(l=>l.slots.charm1.state==='empty')`), 'mark confirmed empty');
  await click('gear-clear-import');
  await waitFor(() => js(`window.api.getGearLoadout().then(l=>l.slots.charm1.state==='missing')`), 'clear import differs from empty');

  // A fresh renderer reparses persisted raw text, restores the tab and recomputes.
  await evaluate(`(async () => { const win=__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));
    await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.webContents.reload();});return true; })()`);
  await waitFor(() => js(`document.getElementById('tab-gear').classList.contains('active') && !!document.getElementById('gear-slot-ringLeft')`), 'restored Gear tab');
  assert.ok(await js(`document.getElementById('gear-total-fire').textContent.includes('+100%')`));
  assert.ok(await js(`!!document.querySelector('.gear-inspector')`));
  await click('gear-slot-ringLeft');
  assert.ok(await js(`document.querySelector('.gear-raw pre').textContent.includes('+50%')`));

  const directory = process.env.GEAR_SMOKE_SCREENSHOTS;
  const screenshot = async (name, width, height = 1000) => {
    await evaluate(`(() => {const win=__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));win.setSize(${width},${height});win.showInactive();return true;})()`);
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    await js(`document.getElementById('gear-root').scrollTop=0;true`);
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    assert.ok(await js(`document.getElementById('gear-root').scrollWidth <= document.getElementById('gear-root').clientWidth + 1`), `Gear overflow at ${width}px`);
    if (directory) {
      await fs.mkdir(directory, { recursive: true });
      await evaluate(`(async()=>{const win=__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));
        const image=await win.webContents.capturePage();__releaseSmokeRequire('node:fs').writeFileSync(${JSON.stringify(path.join(directory, name))},image.toPNG());return true;})()`);
    }
  };
  await screenshot('character-gear-wide.png', 920);
  await screenshot('character-gear-narrow.png', 420);
  await evaluate(`(() => {__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html')).setSize(840,1050);return true;})()`);
  await click('btn-settings');
  assert.equal(await js(`getComputedStyle(document.getElementById('gear-root')).display`), 'none');
  await click('set-close');
  await js(`document.querySelector('#tab-gear .tab-x').click(); true`);
  assert.equal(await js(`document.getElementById('tab-currency').classList.contains('active')`), true);
  await click('btn-settings');
  await click('show-gear-tab');
  await click('set-close');
  assert.notEqual(await js(`getComputedStyle(document.getElementById('tab-gear')).display`), 'none');

  // Replay the reported loadout through the actual import/persistence/UI path.
  const reported = require('../gear/fixtures/reported-items');
  await js(`window.api.saveGearLoadout(window.GearModel.empty())`);
  await evaluate(`(async () => { const win=__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));
    await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.webContents.reload();});return true; })()`);
  await waitFor(() => js(`typeof window.openNetWorthSettings === 'function' && !!window.CharacterGear`), 'reported loadout startup');
  await js(`document.getElementById('notes-modal').classList.add('hidden');
    document.getElementById('settings').classList.add('hidden');document.getElementById('tab-gear').click();true`);
  await waitFor(() => js(`!!document.getElementById('gear-slot-helmet')`), 'reported loadout Gear view');
  await js(`window.CharacterGear.capture(${JSON.stringify(Object.values(reported).join('\n\n'))})`);
  await assign(1, 'ringRight');
  await assign(3, 'weaponI');
  await save();
  for (const [metric, expected] of [['fire', '+21%'], ['cold', '+14%'], ['lightning', '+15%'], ['chaos', '+10%'], ['rarity', '+7%']]) {
    await category(categoryFor(metric));
    assert.ok(await js(`document.getElementById('gear-total-${metric}').textContent.includes(${JSON.stringify(expected)})`));
  }
  assert.equal(await js(`!!document.querySelector('.gear-issues')`), false);
  assert.equal(await js(`document.querySelector('.gear-status').title`), 'Partial totals');
  await checkTag('fire', 'body', 16);
  await checkTag('fire', 'ringRight', 5);
  await checkTag('cold', 'ringRight', 14);
  await checkTag('lightning', 'ringRight', 15);
  await checkTag('chaos', 'ringRight', 10);
  await checkTag('rarity', 'amulet', 7);
  await checkTag('dexterity', 'body', 6);
  await checkTag('mana', 'amulet', 12);
  await checkTag('lifeRegen', 'amulet', 3.7);
  await checkTag('lifeRegen', 'body', 11.9);
  assert.ok(await js(`document.getElementById('gear-total-lifeRegen').textContent.includes('+15.6/s')`));
  await click('gear-total-lifeRegen');
  assert.equal(await js(`document.getElementById('gear-breakdown-lifeRegen').hidden`), false);
  assert.ok(await js(`document.getElementById('gear-breakdown-lifeRegen').textContent.includes('Amulet +3.7/s')`));
  await checkTag('armour', 'body', 574);
  assert.equal(await js(`!!document.getElementById('gear-source-armourIncrease-body')`), false);
  assert.deepEqual(await js(`Array.from(document.getElementById('gear-category').options).map(el=>el.value)`),
    ['resistances', 'attributes', 'resources', 'defences', 'utility']);
  await category('resistances');
  assert.equal(await js(`document.getElementById('gear-source-fire-body').textContent`), 'Body armour +16%');
  assert.equal(await js(`document.getElementById('gear-source-fire-ringRight').textContent`), 'Right ring +5%');
  assert.notEqual(await js(`getComputedStyle(document.getElementById('gear-slot-body'),'::after').backgroundColor`),
    await js(`getComputedStyle(document.getElementById('gear-slot-ringRight'),'::after').backgroundColor`));
  const slotColours = await js(`Array.from(document.querySelectorAll('.gear-slot')).map(el=>getComputedStyle(el,'::after').backgroundColor)`);
  assert.equal(new Set(slotColours).size, 20, 'Every slot has a distinct identity colour');
  await click('gear-source-fire-body');
  assert.equal(await js(`document.getElementById('gear-slot-body').getAttribute('aria-pressed')`), 'true');
  assert.ok(await js(`document.querySelector('.gear-inspector h3').textContent.includes('Body armour')`));
  assert.equal(await js(`document.getElementById('gear-total-fire').getAttribute('aria-pressed')`), 'true');
  await click('gear-slot-amulet');
  assert.ok(await js(`document.querySelector('.gear-inspector').textContent.includes('Beryl Crimson Amulet of Plunder')`));
  assert.ok(await js(`document.querySelector('.gear-inspector').textContent.includes('3.7(2-4) Life Regeneration per second [implicit]')`));
  await click('gear-slot-weaponI');
  assert.equal(await js(`document.querySelectorAll('.gear-other-mod').length`), 6);
  assert.ok(await js(`Array.from(document.querySelectorAll('.gear-other-mod')).some(el=>el.textContent.includes('Adds 1 to 20 Lightning Damage [rune]'))`));
  assert.ok(await js(`Array.from(document.querySelectorAll('.gear-other-mod')).some(el=>el.textContent.includes('Adds 6(6-9) to 11(11-16) Physical Damage [fractured]'))`));
  await screenshot('character-gear-reported-items.png', 920);
  await screenshot('character-gear-reported-items-narrow.png', 420);
  const flask = [
    'Item Class: Life Flasks', 'Rarity: Magic', 'Opaque Colossal Life Flask of the Medic',
    '--------', 'Requires: Level 30', '--------', 'Item Level: 35',
    '--------', '{ Prefix Modifier "Opaque" (Tier: 4) }', '44(41-45)% increased Amount Recovered',
    '{ Suffix Modifier "of the Medic" (Tier: 5) }',
    '24(21-25)% Chance to gain a charge when you kill an enemy', '--------',
    'Right click to drink. Can only hold charges while in belt. Refill at Wells or by killing monsters.',
  ].join('\n');
  await click('gear-slot-lifeFlask');
  await js(`window.CharacterGear.capture(${JSON.stringify(flask)})`);
  await save();
  assert.equal(await js(`!!document.querySelector('.gear-issues')`), false, 'Flask instructions must not mark equipment totals incomplete');
  assert.equal(await js(`document.querySelectorAll('.gear-other-mod').length`), 2);
  assert.equal(await js(`document.querySelector('.gear-inspector').textContent.includes('Unrecognized modifier')`), false);
  assert.ok(await js(`document.querySelector('.gear-raw pre').textContent.includes('Right click to drink.')`));
  const exclusiveRarity = `Item Class: Body Armours\nRarity: Unique\nGreed's Embrace\nVaal Cuirass\n--------\nItem Level: 82\n--------\n100% increased Rarity of Items found\nYour other Modifiers to Rarity of Items found do not apply`;
  await click('gear-slot-body');
  await js(`window.CharacterGear.capture(${JSON.stringify(exclusiveRarity)})`);
  await save();
  await checkTag('rarity', 'body', 100);
  assert.equal(await js(`!!document.getElementById('gear-source-rarity-amulet')`), false, 'Suppressed rarity must not produce a contribution tag');
  const engraved = copied('Daggers', 'Engraved Knife', ['40% increased Physical Damage'], 'Artwork regression dagger');
  await click('gear-slot-offhandI');
  await js(`window.CharacterGear.capture(${JSON.stringify(engraved)})`);
  await save();
  await waitFor(() => js(`(() => {const img=document.querySelector('#gear-slot-offhandI img');
    return !!img && img.src.startsWith('ee2://root/data/artwork/') && img.complete && img.naturalWidth>0;})()`), 'Engraved Knife shared offline art');
  const imagePaths = await evaluate(`(() => {
    const manifest=__releaseSmokeRequire('./renderer/vendor/ee2/data/artwork-manifest.json');
    return manifest.files;
  })()`);
  const imageAudit = await js(`(async () => {
    const paths=${JSON.stringify(imagePaths)},failed=[];let next=0;
    await Promise.all(Array.from({length:4},async()=>{
      while(next<paths.length){
        const path=paths[next++];
        const ok=await new Promise(resolve=>{
          const img=new Image();
          img.onload=()=>resolve(img.naturalWidth>0);
          img.onerror=()=>resolve(false);
          img.src='ee2://root/data/artwork/'+path.split('/').map(encodeURIComponent).join('/');
        });
        if(!ok)failed.push(path);
      }
    }));
    return {checked:paths.length,failed};
  })()`);
  assert.ok(imageAudit.checked > 0);
  assert.deepEqual(imageAudit.failed, [], 'Every bundled exact-art replacement must decode');
  const renderedArt = await js(`(async () => {
    const choices=[['ITEM','Engraved Knife'],['ITEM','Holy Longsword'],['GEM','Abundant Remnants I'],['UNIQUE','Abyssus']];
    const results=[];
    for (const [ns,name] of choices) {
      const entry=window.EE2.itemByRef(ns,name)[0];
      results.push(await new Promise(resolve=>{
        const img=new Image();
        img.onload=()=>resolve({name,ok:img.naturalWidth>0,fallback:!!entry.iconFallback});
        img.onerror=()=>resolve({name,ok:false,fallback:!!entry.iconFallback});
        img.src=entry.icon;
      }));
    }
    return results;
  })()`);
  assert.ok(renderedArt.every((entry) => entry.ok), JSON.stringify(renderedArt));
  assert.equal(renderedArt[0].fallback, false);
  assert.equal(renderedArt[3].fallback, true);
  await js(`window.ItemTab.demoLoad(${JSON.stringify(engraved)})`);
  await click('tab-items');
  await waitFor(() => js(`(() => {const img=document.querySelector('.hd-icon');
    return !!img && img.src.includes('/Dagger06.webp') && img.complete && img.naturalWidth>0;})()`), 'Price Check shares repaired Engraved Knife art');
  await js('window.ItemTab.demoClear();true');
  await click('tab-gear');
  await screenshot('character-gear-offline-artwork.png', 920);
  // Full category walkthrough with real item parsing and six saved charm slots.
  await js(`window.api.saveGearLoadout(window.GearModel.empty())`);
  await evaluate(`(async () => { const win=__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html'));
    await new Promise(resolve=>{win.webContents.once('did-finish-load',resolve);win.webContents.reload();});return true; })()`);
  await waitFor(() => js(`typeof window.openNetWorthSettings === 'function' && !!window.CharacterGear`), 'category walkthrough startup');
  await js(`document.getElementById('notes-modal').classList.add('hidden');
    document.getElementById('settings').classList.add('hidden');document.getElementById('tab-gear').click();true`);
  await waitFor(() => js(`!!document.getElementById('gear-slot-charm6')`), 'six charm slots');
  const attributeRing = copied('Rings', 'Gold Ring', ['+8 to Strength', '+20 to maximum Life',
    '+30 to maximum Mana', '10% increased maximum Mana', '20% increased Rarity of Items found']);
  const statsHelmet = [
    'Item Class: Helmets', 'Rarity: Rare', 'Category helmet', 'Rusted Greathelm', '--------',
    'Armour: 200 (augmented)', '--------', 'Requires: Level 20, 99 Str', '--------',
    'Item Level: 80', '--------', '+20 to Strength', '+10 to all Attributes',
    '50% increased Armour', '2 Life Regeneration per second', '+10% to all Elemental Resistances',
  ].join('\n');
  const utilityBoots = copied('Boots', 'Rawhide Boots', ['20% increased Movement Speed', '+15 to Spirit']);
  const recoveryAmulet = copied('Amulets', 'Gold Amulet', ['Gain 12 Life per enemy killed', 'Gain 8 Mana per enemy killed',
    'Recover 2% of maximum Life on Kill', 'Recover 3% of maximum Mana on Kill', '15% increased Life and Mana Regeneration Rate']);
  const skillWand = copied('Wands', 'Dueling Wand', ['+1 to Level of all Skills', '+3 to Level of all Spell Skills', '+2 to Level of all Fire Spell Skills']);
  await js(`window.CharacterGear.capture(${JSON.stringify([belt, attributeRing, statsHelmet, utilityBoots, recoveryAmulet, skillWand].join('\n\n'))})`);
  await assign(5, 'weaponI');
  await assign(1, 'ringLeft'); await save();
  await checkTag('strength', 'ringLeft', 14.4);
  await checkTag('strength', 'helmet', 30);
  assert.equal(await js(`document.getElementById('gear-total-strength').textContent.includes('%')`), false);
  await click('gear-total-strength');
  assert.ok(await js(`document.getElementById('gear-breakdown-strength').textContent.includes('Belt')`));
  assert.ok(await js(`document.getElementById('gear-breakdown-strength').textContent.includes('+8 -> +14.4')`));
  await click('gear-total-dexterity');
  assert.equal(await js(`document.getElementById('gear-breakdown-strength').hidden`), true);
  assert.equal(await js(`document.querySelectorAll('.gear-stat-breakdown:not([hidden])').length`), 1);
  await checkTag('life', 'ringLeft', 36);
  await checkTag('mana', 'ringLeft', 54);
  await category('resources');
  assert.ok(await js(`document.getElementById('gear-total-manaIncrease').textContent.includes('+18%')`));
  await checkTag('armour', 'helmet', 200);
  await checkTag('movementSpeed', 'boots', 20);
  await checkTag('spirit', 'boots', 15);
  await checkTag('lifeOnKill', 'amulet', 12);
  assert.ok(await js(`document.getElementById('gear-source-lifeOnKill-amulet').textContent.includes('+12/kill')`));
  await checkTag('manaOnKill', 'amulet', 8);
  await checkTag('lifeOnKillPercent', 'amulet', 2);
  assert.ok(await js(`document.getElementById('gear-source-lifeOnKillPercent-amulet').textContent.includes('+2%/kill')`));
  await checkTag('manaOnKillPercent', 'amulet', 3);
  await checkTag('lifeRegenRate', 'amulet', 15);
  await checkTag('manaRegenRate', 'amulet', 15);
  await checkTag('skillAll', 'weaponI', 1);
  await checkTag('skillSpell', 'weaponI', 3);
  await checkTag('skillFireSpell', 'weaponI', 2);
  assert.equal(await js(`document.getElementById('gear-total-skillAll').textContent.includes('%')`), false);
  const charm = 'Item Class: Charms\nRarity: Normal\nGolden Charm\n--------\nItem Level: 80';
  await click('gear-slot-charm6');
  await js(`window.CharacterGear.capture(${JSON.stringify(charm)})`); await save();
  assert.equal(await js(`window.api.getGearLoadout().then(l=>l.slots.charm6.state)`), 'saved');
  for (const key of ['resistances', 'attributes', 'resources', 'defences', 'utility']) {
    await category(key);
    await containedTiles();
    await screenshot(`character-gear-${key}.png`, 920);
    await screenshot(`character-gear-${key}-narrow.png`, 420);
    await containedTiles();
    assert.ok(await js(`Array.from(document.querySelectorAll('.gear-stat-tile')).every(tile=>{
      const box=tile.getBoundingClientRect();
      const tags=tile.querySelector('.gear-source-tags').getBoundingClientRect();
      return !tile.querySelectorAll('.gear-source-tag').length || (tags.left>=box.left && tags.right<=box.right);
    })`));
  }
  await evaluate(`(() => {__releaseSmokeWindows.find(w=>!w.isDestroyed() && w.webContents.getURL().endsWith('index.html')).setSize(840,900);return true;})()`);
  for (const key of ['resistances', 'attributes', 'resources', 'defences', 'utility']) {
    await category(key);
    await js(`(() => {const open=document.querySelector('.gear-total[aria-expanded="true"]');if(open)open.click();document.getElementById('gear-root').scrollTop=0;return true;})()`);
    const layout = await js(`(() => {
      const root=document.getElementById('gear-root').getBoundingClientRect();
      const toolbar=document.querySelector('.gear-toolbar').getBoundingClientRect();
      const columns=document.querySelector('.gear-columns').getBoundingClientRect();
      const paper=document.querySelector('.gear-paper-panel').getBoundingClientRect();
      const inspector=document.querySelector('.gear-inspector').getBoundingClientRect();
      const charms=Array.from(document.querySelectorAll('.gear-charms .gear-slot')).map(el=>el.getBoundingClientRect().top);
      return {toolbar:toolbar.height,contentStart:columns.top-root.top,paperHeight:paper.height,paperWidth:paper.width,
        fits:columns.bottom<=root.bottom,inspectorVisible:inspector.bottom<=root.bottom,charmsOneRow:new Set(charms).size===1,
        maxCardHeight:Math.max(...Array.from(document.querySelectorAll('.gear-doll .gear-slot')).map(el=>el.getBoundingClientRect().height))};
    })()`);
    assert.ok(layout.toolbar <= 50, `${key}: ${JSON.stringify(layout)}`);
    assert.ok(layout.contentStart <= 70, `${key}: ${JSON.stringify(layout)}`);
    assert.ok(layout.paperHeight <= 510 && layout.paperWidth <= 360, `${key}: ${JSON.stringify(layout)}`);
    assert.ok(layout.maxCardHeight <= 84 && layout.charmsOneRow, `${key}: ${JSON.stringify(layout)}`);
    assert.ok(layout.fits && layout.inspectorVisible, `${key}: ${JSON.stringify(layout)}`);
    await containedTiles();
  }
  await category('resistances');
  await click('gear-slot-helmet');
  await screenshot('character-gear-compact-overview.png', 840, 900);
  await category('resources');
  await screenshot('character-gear-compact-recovery.png', 840, 900);
  await category('utility');
  await screenshot('character-gear-compact-skills.png', 840, 900);
  console.log('PASS Character Gear: keyboard/batch imports, explicit destinations, replacement previews, ring scaling, conditions, two-handed conflicts, weapon sets, saved raw text/empty states, reload, tab visibility and 420px layout.');
  console.log('PASS reported four-item loadout: exact resistance/rarity totals, no fractured-footer warnings, original magic name and all other recognized modifiers with copied damage ranges.');
  console.log('PASS contribution tags: generic slot labels, matching distinct colours, adjusted/negative/max values, slot selection, inactive/suppressed exclusions and narrow wrapping.');
  console.log('PASS slot-first imports: selected left/right ring, weapon set II and charm destinations; fixed review target, mismatch rejection, replacement confirmation and secondary bulk assignment.');
  console.log(`PASS shared artwork: ${imageAudit.checked} exact replacement images decoded; Engraved Knife renders in Gear and Price Check; unresolved art has explicit generic fallback.`);
  console.log('PASS categorized Gear: five categories, attribute/resource units, local defence deduplication, expandable source adjustments, six charms and tags contained inside tiles at wide/narrow widths.');
  console.log('PASS compact Gear: toolbar <=50px, equipment cards <=84px, six charms on one row, right-column inspector and all category overviews fit an 840x900 window; on-kill recovery and skill scopes retain separate units.');
};
