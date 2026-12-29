'use strict';
(function () {
  const M = window.GearModel;
  const state = { loadout: null, items: {}, failed: {}, selected: 'helmet', metric: 'fire', category: 'resistances', expanded: new Set(),
    pending: [], clearSlots: new Set(), text: '', notice: '', loadError: '', busy: false, saving: false, focusId: null, bulkOpen: false };
  let loading = null;
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const label = (slot) => t(`gear.slot.${slot}`);
  const metricLabel = (metric) => t(`gear.metric.${metric}`);
  const format = (value, metric = 'fire') => {
    const number = `${value > 0 ? '+' : ''}${Number(value.toFixed(2))}`;
    if (M.UNIT[metric] === 'perKill' || M.UNIT[metric] === 'percentPerKill') {
      return t('gear.per_kill', { value: `${number}${M.UNIT[metric] === 'percentPerKill' ? '%' : ''}` });
    }
    return ['flat', 'levels'].includes(M.UNIT[metric]) ? number : M.UNIT[metric] === 'perSecond' || M.UNIT[metric] === 'percentPerSecond'
      ? t('gear.per_second', { value: `${number}${M.UNIT[metric] === 'percentPerSecond' ? '%' : ''}` }) : `${number}%`;
  };
  const lineText = (line) => line.property ? t(line.ref)
    : line.text || line.ref.replace(/#/g, String(Number((line.original ?? line.value ?? 0).toFixed(2))));
  const errorText = (err) => err.message && err.message.startsWith('gear.') ? t(err.message) : String(err.message || err);
  const disabled = () => state.busy || state.saving;
  function button(text, action, cls = '') {
    const el = node('button', `gear-button ${cls}`, text);
    el.type = 'button';
    el.disabled = disabled();
    el.addEventListener('click', action);
    return el;
  }
  async function parse(rawText) {
    const result = await window.ItemTab.parseEquipment(rawText);
    if (!result.ok) throw new Error(result.error);
    return M.fromParsed(result.item);
  }
  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        state.loadError = '';
        const loadout = M.validate(await window.api.getGearLoadout());
        const items = {}, failed = {};
        for (const slot of M.SLOTS) if (loadout.slots[slot].state === 'saved') {
          try { items[slot] = await parse(loadout.slots[slot].rawText); }
          catch (err) { failed[slot] = errorText(err); }
        }
        state.loadout = loadout;
        state.items = items;
        state.failed = failed;
      } catch (err) {
        console.error('Character Gear load:', err);
        state.loadError = errorText(err);
      }
      render();
    })();
    return loading;
  }
  async function persist(loadout, items = state.items) {
    state.saving = true;
    state.notice = '';
    render();
    try {
      const saved = M.validate(await window.api.saveGearLoadout(loadout));
      state.loadout = saved;
      state.items = items;
      state.failed = Object.fromEntries(Object.entries(state.failed).filter(([key]) => saved.slots[key].state === 'saved' && !items[key]));
      state.notice = t('gear.saved');
      return true;
    } catch (err) {
      console.error('Character Gear save:', err);
      state.notice = t('gear.error.save', { error: errorText(err) });
      return false;
    } finally { state.saving = false; render(); }
  }
  async function capture(text, { bulk = false, target = state.selected } = {}) {
    if (!state.loadout || disabled()) return;
    state.busy = true;
    state.notice = '';
    state.text = '';
    state.pending = [];
    state.clearSlots.clear();
    render();
    try {
      const blocks = M.splitBlocks(text), pending = [];
      const selectedSlotImport = !bulk && blocks.length === 1;
      if (!selectedSlotImport) state.text = text;
      for (let index = 0; index < blocks.length; index++) {
        try {
          const item = await parse(blocks[index]);
          const slots = M.destinations(item);
          if (selectedSlotImport && !slots.includes(target)) {
            pending.push({ item: null, slot: '', error: t('gear.error.selected_slot', { slot: label(target) }) });
          } else {
            pending.push({ item, slot: selectedSlotImport ? target : slots.length === 1 ? slots[0] : '',
              locked: selectedSlotImport, error: '' });
          }
        } catch (err) {
          pending.push({ item: null, slot: '', error: t('gear.error.parse', { number: index + 1, error: errorText(err) }) });
        }
      }
      state.pending = pending;
      state.clearSlots = new Set();
      state.bulkOpen = false;
    } catch (err) { state.notice = errorText(err); }
    finally {
      state.busy = false;
      render();
      document.getElementById('gear-review-heading')?.focus();
    }
  }
  async function paste({ bulk = false } = {}) {
    const target = state.selected;
    try { await capture(await window.api.readClipboard(), { bulk, target }); }
    catch (err) { state.notice = t('gear.error.clipboard', { error: errorText(err) }); render(); }
  }
  function preview() {
    if (!state.pending.length || state.pending.some((row) => row.error)) return null;
    try { return M.proposal(state.loadout, state.items, state.pending, [...state.clearSlots]); }
    catch (err) { return { error: errorText(err) }; }
  }
  async function confirm() {
    const next = preview();
    if (!next || next.error || disabled()) return;
    if (await persist(next.loadout, next.items)) {
      state.pending = [];
      state.clearSlots.clear();
      state.text = '';
      render();
      document.getElementById(`gear-slot-${state.selected}`)?.focus();
    }
  }
  function slotButton(slot, assessment, mini = false) {
    const record = state.loadout.slots[slot], item = state.items[slot];
    const data = assessment.slots[slot];
    const contributes = !!data && (data.totals[state.metric] !== 0 || data.maximum[state.metric] !== 0
      || data.lines.some((row) => row.metrics.includes(state.metric) && row.value !== 0));
    const el = button('', () => { state.selected = slot; render(); document.getElementById(`gear-slot-${slot}`)?.focus(); },
      `gear-slot gear-slot-tone-${slot} gear-rarity-${item?.rarity || 'Normal'}${state.selected === slot ? ' gear-selected' : ''}${contributes ? ' gear-contributor' : ''}`);
    el.id = `gear-slot-${slot}`;
    el.dataset.slot = slot;
    el.dataset.state = record.state;
    el.setAttribute('aria-pressed', String(state.selected === slot));
    const itemName = item?.name || (record.state === 'saved' ? t('gear.review') : t(`gear.state.${record.state}`));
    const contribution = data?.totals[state.metric] || data?.maximum[state.metric] || 0;
    const description = `${label(slot)}: ${itemName}${contribution ? `; ${metricLabel(state.metric)} ${format(contribution, state.metric)}` : ''}`;
    el.title = description;
    el.setAttribute('aria-label', description);
    el.appendChild(node('span', 'gear-slot-label', label(slot)));
    const main = node('span', 'gear-slot-main');
    if (item?.icon) {
      const img = document.createElement('img');
      img.src = item.icon; img.alt = ''; img.loading = 'lazy';
      if (item.iconFallback) img.title = t('gear.artwork_missing');
      img.addEventListener('error', () => img.remove(), { once: true });
      main.appendChild(img);
    }
    main.appendChild(node('span', 'gear-item-name', mini && record.state === 'missing' ? t('gear.state.missing_short') : itemName));
    el.appendChild(main);
    if (contribution && !mini) el.appendChild(node('span', 'gear-slot-value', `${metricLabel(state.metric)} ${format(contribution, state.metric)}`));
    return el;
  }
  function weaponSetControl() {
    const selectLabel = node('label', 'gear-set-label');
    selectLabel.appendChild(node('span', 'gear-visually-hidden', t('gear.set')));
    const select = node('select', 'gear-select');
    select.id = 'gear-active-set';
    for (const key of ['I', 'II']) {
      const option = node('option', '', t(`gear.set_${key}`));
      option.value = key; select.appendChild(option);
    }
    select.value = state.loadout.activeSet;
    select.disabled = disabled() || state.pending.length > 0;
    select.addEventListener('change', () => {
      const next = M.validate(state.loadout);
      next.activeSet = select.value;
      persist(next);
    });
    selectLabel.appendChild(select);
    return selectLabel;
  }
  function paperDoll(assessment) {
    const panel = node('section', 'gear-panel gear-paper-panel');
    panel.setAttribute('aria-label', t('gear.title'));
    const set = state.loadout.activeSet;
    const doll = node('div', 'gear-doll');
    doll.setAttribute('aria-label', t('gear.title'));
    for (const slot of ['helmet', 'amulet', `weapon${set}`, 'body', `offhand${set}`, 'gloves', 'belt', 'boots', 'ringLeft', 'ringRight']) {
      const el = slotButton(slot, assessment);
      el.classList.add(`gear-position-${slot.replace(/(?:I|II)$/, '')}`);
      doll.appendChild(el);
    }
    panel.appendChild(doll);
    const flasks = node('div', 'gear-flasks');
    for (const slot of ['lifeFlask', 'manaFlask']) flasks.appendChild(slotButton(slot, assessment, true));
    panel.appendChild(flasks);
    const charms = node('div', 'gear-charms');
    for (const slot of M.CHARMS) charms.appendChild(slotButton(slot, assessment, true));
    panel.appendChild(charms);
    const other = set === 'I' ? 'II' : 'I';
    const inactive = node('details', 'gear-inactive');
    inactive.appendChild(node('summary', '', `${t(`gear.set_${other}`)} - ${t('gear.inactive')}`));
    const slots = node('div', 'gear-accessories');
    for (const slot of [`weapon${other}`, `offhand${other}`]) slots.appendChild(slotButton(slot, assessment));
    inactive.appendChild(slots); panel.appendChild(inactive);
    return panel;
  }
  function contributionTags(assessment, metric, maximum = false) {
    const tags = node('div', 'gear-source-tags');
    tags.setAttribute('aria-label', t('gear.contribution_sources', { metric: metricLabel(metric) }));
    const field = maximum ? 'maximum' : 'totals';
    for (const slot of M.SLOTS) {
      const value = assessment.slots[slot]?.[field][metric];
      if (!Number.isFinite(value) || value === 0) continue;
      const tag = button(`${label(slot)} ${format(value, metric)}`, () => {
        state.selected = slot;
        state.metric = metric;
        render();
        document.getElementById(`gear-slot-${slot}`)?.focus({ preventScroll: true });
      }, `gear-source-tag gear-slot-tone-${slot}`);
      tag.id = `gear-${maximum ? 'max-' : ''}source-${metric}-${slot}`;
      tag.dataset.slot = slot;
      tag.dataset.metric = metric;
      tag.dataset.value = String(value);
      tag.setAttribute('aria-label', t('gear.inspect_contribution', {
        slot: label(slot), metric: `${maximum ? t('gear.maximum') + ': ' : ''}${metricLabel(metric)}`, value: format(value, metric),
      }));
      tags.appendChild(tag);
    }
    return tags;
  }
  function statTile(assessment, metric, maximum = false) {
    const key = `${maximum ? 'max-' : ''}${metric}`, field = maximum ? 'maximum' : 'totals';
    const tile = node('section', 'gear-stat-tile');
    tile.dataset.metric = metric; tile.dataset.maximum = String(maximum);
    const row = button('', () => {
      state.metric = metric;
      const open = !state.expanded.has(key);
      state.expanded.clear();
      if (open) state.expanded.add(key);
      render();
      document.getElementById(`gear-total-${key}`)?.focus({ preventScroll: true });
    }, 'gear-total');
    row.id = `gear-total-${key}`;
    row.setAttribute('aria-pressed', String(metric === state.metric));
    row.setAttribute('aria-expanded', String(state.expanded.has(key)));
    row.setAttribute('aria-controls', `gear-breakdown-${key}`);
    row.append(node('span', '', metricLabel(metric)), node('strong', '', format(assessment[field][metric], metric)));
    tile.appendChild(row);
    const warning = assessment.warnings.filter((w) => w.metrics.includes(metric));
    if (warning.length) {
      const note = node('span', 'gear-stat-note', t('gear.notes_count', { count: warning.length }));
      note.title = warning.map((entry) => t(entry.code)).join('\n');
      row.appendChild(note);
    }
    tile.appendChild(contributionTags(assessment, metric, maximum));
    const breakdown = node('div', 'gear-stat-breakdown');
    breakdown.id = `gear-breakdown-${key}`;
    breakdown.hidden = !state.expanded.has(key);
    breakdown.appendChild(node('h4', '', t('gear.breakdown')));
    let count = 0;
    for (const slot of M.SLOTS) {
      for (const line of assessment.slots[slot]?.lines || []) {
        if (line.maximum !== maximum || !line.metrics.includes(metric)) continue;
        count++;
        const source = node('div', 'gear-breakdown-source');
        source.appendChild(node('strong', '', `${label(slot)} ${format(line.value, metric)}`));
        source.appendChild(node('p', 'gear-sub', `${lineText(line)} [${line.kind === 'property' ? t('gear.source.property') : line.kind}]`));
        if (line.original !== line.value) {
          source.appendChild(node('p', 'gear-sub', t('gear.adjusted_value', {
            from: format(line.original, metric), to: format(line.value, metric),
            source: line.adjustment.map((entry) => label(entry.slot)).join(', ') || t('gear.adjust.rarity'),
          })));
        }
        breakdown.appendChild(source);
      }
    }
    if (!count) breakdown.appendChild(node('p', 'gear-sub', t('gear.no_contribution')));
    const conditional = assessment.conditions.filter((line) => line.metrics.includes(metric));
    if (conditional.length) {
      breakdown.appendChild(node('h4', '', t('gear.conditional')));
      for (const line of conditional) breakdown.appendChild(node('p', 'gear-sub',
        `${label(line.slot)}: ${lineText(line)} - ${t(line.condition)}`));
    }
    for (const entry of warning) breakdown.appendChild(node('p', 'gear-warning',
      `${entry.slot ? label(entry.slot) + ': ' : ''}${t(entry.code)}${entry.ref ? ' - ' + entry.ref : ''}`));
    tile.appendChild(breakdown);
    return tile;
  }
  function totals(assessment) {
    const panel = node('section', 'gear-panel gear-summary');
    panel.setAttribute('aria-label', t('gear.totals'));
    const header = node('div', 'gear-summary-header');
    const categoryLabel = node('label', 'gear-category-label');
    categoryLabel.appendChild(node('span', 'gear-visually-hidden', t('gear.category')));
    const selector = node('select', 'gear-select');
    selector.id = 'gear-category';
    for (const key of Object.keys(M.CATEGORIES)) {
      const option = node('option', '', t(`gear.category.${key}`));
      option.value = key; selector.appendChild(option);
    }
    selector.value = state.category;
    selector.title = t(`gear.category_note.${state.category}`);
    selector.addEventListener('change', () => {
      state.category = selector.value;
      state.metric = M.CATEGORIES[state.category][0];
      render();
      document.getElementById('gear-category')?.focus({ preventScroll: true });
    });
    categoryLabel.appendChild(selector); header.appendChild(categoryLabel);
    const total = M.activeSlots(state.loadout.activeSet).length;
    const status = node('span', 'gear-status', t('gear.recorded', { count: total - assessment.missing.length, total }));
    status.title = t(assessment.partial ? 'gear.partial' : 'gear.complete');
    status.setAttribute('aria-label', `${status.title}: ${status.textContent}`);
    header.appendChild(status); panel.appendChild(header);
    for (const conflict of assessment.conflicts.filter((c) => c.slots.some((slot) => M.activeSlots(state.loadout.activeSet).includes(slot)))) {
      panel.appendChild(node('p', 'gear-warning', t(conflict.code)));
    }
    const primary = {
      resistances: M.RESISTS, attributes: ['strength', 'dexterity', 'intelligence'],
      resources: ['life', 'mana', 'lifeRegen', 'manaRegen'],
      defences: ['armour', 'evasion', 'energyShield', 'runicWard', 'block'],
      utility: ['rarity', 'movementSpeed', 'spirit'],
    };
    const statGrid = node('div', 'gear-stat-grid');
    for (const metric of M.CATEGORIES[state.category]) {
      if (primary[state.category].includes(metric) || assessment.totals[metric]
        || assessment.conditions.some((line) => line.metrics.includes(metric))
        || assessment.warnings.some((warning) => warning.metrics.length < M.METRICS.length
          && warning.metrics.includes(metric))) statGrid.appendChild(statTile(assessment, metric));
    }
    panel.appendChild(statGrid);
    if (state.category === 'resistances') {
      const maximums = M.RESISTS.filter((metric) => assessment.maximum[metric]
        || assessment.conditions.some((line) => line.maximum && line.metrics.includes(metric)));
      if (maximums.length) {
        panel.appendChild(node('h4', '', t('gear.maximum')));
        const grid = node('div', 'gear-stat-grid');
        for (const metric of maximums) grid.appendChild(statTile(assessment, metric, true));
        panel.appendChild(grid);
      }
    }
    return panel;
  }
  function inspector(assessment) {
    const slot = state.selected, record = state.loadout.slots[slot], item = state.items[slot];
    const panel = node('section', 'gear-panel gear-inspector');
    panel.appendChild(node('h3', '', label(slot)));
    panel.appendChild(node('p', 'gear-inspector-name', item?.name || t(`gear.state.${record.state}`)));
    if (item?.iconFallback) panel.appendChild(node('p', 'gear-sub', t('gear.artwork_missing')));
    const actions = node('div', 'gear-actions');
    const setState = async (value) => {
      const next = M.validate(state.loadout), items = { ...state.items };
      next.slots[slot] = { state: value }; delete items[slot];
      await persist(next, items);
    };
    const forget = button(t('gear.forget'), () => setState('missing'));
    const markEmpty = button(t('gear.empty'), () => setState('empty'));
    forget.id = 'gear-clear-import'; markEmpty.id = 'gear-mark-empty';
    forget.disabled ||= state.pending.length > 0;
    markEmpty.disabled ||= state.pending.length > 0;
    actions.append(forget, markEmpty); panel.appendChild(actions);
    actions.title = t('gear.remove_help');
    if (state.failed[slot]) panel.appendChild(node('p', 'gear-warning', t('gear.error.restore', { error: state.failed[slot] })));
    if (record.state === 'saved') {
      panel.querySelector('h3').title = t('gear.saved_at', { time: new Date(record.savedAt).toLocaleString() });
      if (!assessment.slots[slot]) panel.appendChild(node('p', 'gear-sub', t('gear.inactive')));
      const allLines = assessment.slots[slot]?.lines || item?.contributions || [];
      const lines = allLines.filter((line) => line.metrics.some((metric) => M.CATEGORIES[state.category].includes(metric)));
      if (!lines.length && !item?.conditions.length && !item?.interactions.length) panel.appendChild(node('p', 'gear-sub', t('gear.no_mods')));
      for (const line of lines.slice(0, 3)) {
        panel.appendChild(node('p', `gear-mod${line.metrics.includes(state.metric) ? ' gear-emphasis' : ''}`,
          `${lineText(line)} [${line.kind}]`));
      }
      const remaining = allLines.filter((line) => !lines.slice(0, 3).includes(line));
      if (remaining.length) {
        const more = node('details', 'gear-extra-modifiers');
        more.appendChild(node('summary', '', t('gear.more_modifiers', { count: remaining.length })));
        for (const line of remaining) more.appendChild(node('p', 'gear-mod', `${lineText(line)} [${line.kind}]`));
        panel.appendChild(more);
      }
      if (item?.conditions.length) {
        const conditions = node('details', 'gear-item-conditions');
        conditions.appendChild(node('summary', '', `${t('gear.conditional')} (${item.conditions.length})`));
        for (const line of item.conditions) conditions.appendChild(node('p', 'gear-sub',
          `${lineText(line)} - ${t(line.condition)}`));
        panel.appendChild(conditions);
      }
      for (const line of item?.interactions || []) panel.appendChild(node('p', 'gear-mod',
        line.ref.replace(/#/g, String(line.value ?? '?'))));
      if (item?.warnings.length) {
        const notes = node('details', 'gear-item-notes');
        notes.appendChild(node('summary', 'gear-warning', t('gear.notes_count', { count: item.warnings.length })));
        for (const warning of item.warnings) notes.appendChild(node('p', 'gear-warning', `${t(warning.code)}: ${warning.ref}`));
        panel.appendChild(notes);
      }
      if (item?.otherModifiers.length) {
        const other = node('details', 'gear-other-modifiers');
        other.appendChild(node('summary', '', `${t('gear.other_modifiers')} (${item.otherModifiers.length})`));
        for (const modifier of item.otherModifiers) other.appendChild(node('p', 'gear-mod gear-other-mod',
          `${modifier.text} [${modifier.kind}]`));
        panel.appendChild(other);
      }
      const changes = assessment.slots[slot]?.adjustments || [];
      if (changes.length) {
        const adjustments = node('details', 'gear-item-adjustments');
        adjustments.appendChild(node('summary', '', t('gear.adjustments')));
        for (const change of changes) adjustments.appendChild(node('p', 'gear-sub',
          `${t(change.code)}: ${change.ref.replace(/#/g, String(change.from))} - ${t('gear.from_to', {
            from: format(change.from, change.metrics[0]), to: format(change.to, change.metrics[0]),
          })}${change.sources ? ' (' + change.sources.map((s) => label(s.slot)).join(', ') + ')' : ''}`));
        panel.appendChild(adjustments);
      }
      const raw = node('details', 'gear-raw');
      raw.appendChild(node('summary', '', t('gear.raw')));
      raw.appendChild(node('pre', '', record.rawText)); panel.appendChild(raw);
    }
    return panel;
  }
  function reviewPanel() {
    const panel = node('section', 'gear-panel gear-review');
    const heading = node('h3', '', t('gear.review_title'));
    heading.id = 'gear-review-heading'; heading.tabIndex = -1; panel.appendChild(heading);
    const occupied = new Set(state.pending.map((row) => row.slot));
    state.pending.forEach((row, index) => {
      const card = node('div', 'gear-review-item');
      if (row.error) card.appendChild(node('p', 'gear-warning', row.error));
      else {
        card.appendChild(node('strong', '', row.item.name));
        if (row.locked) {
          card.appendChild(node('p', 'gear-destination', t('gear.selected_destination', { slot: label(row.slot) })));
        } else {
          const destination = node('label', '', t('gear.destination', { name: row.item.name }));
          const select = node('select', 'gear-select');
          select.dataset.reviewIndex = String(index);
          select.appendChild(node('option', '', t('gear.choose_slot')));
          select.options[0].value = '';
          for (const slot of M.destinations(row.item)) {
            const option = node('option', '', label(slot)); option.value = slot; select.appendChild(option);
          }
          select.value = row.slot; select.disabled = disabled();
          select.addEventListener('change', () => { row.slot = select.value; state.clearSlots.clear(); render(); document.querySelector(`[data-review-index="${index}"]`)?.focus(); });
          destination.appendChild(select); card.appendChild(destination);
        }
        if (row.slot) {
          const prior = state.items[row.slot]?.name || t(`gear.state.${state.loadout.slots[row.slot].state}`);
          card.appendChild(node('p', 'gear-sub', t('gear.previous', { name: prior })));
          if (state.loadout.slots[row.slot].state === 'saved') {
            card.appendChild(node('p', 'gear-warning', t('gear.replacement')));
            card.appendChild(node('p', 'gear-sub', t('gear.modifiers_before')));
            for (const line of state.items[row.slot]?.contributions || []) card.appendChild(node('p', 'gear-sub',
              lineText(line)));
            card.appendChild(node('p', 'gear-sub', t('gear.modifiers_after')));
          }
          const counterpart = row.slot.startsWith('weapon') ? row.slot.replace('weapon', 'offhand')
            : row.slot.startsWith('offhand') ? row.slot.replace('offhand', 'weapon') : null;
          if (counterpart && !occupied.has(counterpart) && state.loadout.slots[counterpart].state === 'saved') {
            const lab = node('label', 'gear-clear-counterpart');
            const check = document.createElement('input'); check.type = 'checkbox';
            check.dataset.clearSlot = counterpart; check.checked = state.clearSlots.has(counterpart); check.disabled = disabled();
            check.addEventListener('change', () => { check.checked ? state.clearSlots.add(counterpart) : state.clearSlots.delete(counterpart); render(); });
            lab.append(check, document.createTextNode(t('gear.clearing', { slot: label(counterpart) })));
            card.appendChild(lab);
          }
        }
        for (const line of row.item.contributions) card.appendChild(node('p', 'gear-sub', lineText(line)));
        for (const line of row.item.interactions) card.appendChild(node('p', 'gear-sub', line.ref.replace(/#/g, String(line.value ?? '?'))));
        for (const line of row.item.conditions) card.appendChild(node('p', 'gear-sub',
          `${line.ref.replace(/#/g, String(line.value ?? '?'))} - ${t(line.condition)}`));
        for (const warning of row.item.warnings) card.appendChild(node('p', 'gear-warning', `${t(warning.code)}: ${warning.ref}`));
      }
      card.appendChild(button(t('gear.drop_import'), () => { state.pending.splice(index, 1); state.clearSlots.clear(); render(); }));
      panel.appendChild(card);
    });
    const next = preview();
    if (next?.error) panel.appendChild(node('p', 'gear-warning', next.error));
    if (next && !next.error) {
      panel.appendChild(node('h4', '', t('gear.preview')));
      for (const metric of M.METRICS) {
        if (next.before.totals[metric] === next.after.totals[metric]) continue;
        panel.appendChild(node('p', 'gear-preview-value', `${metricLabel(metric)}: ${format(next.before.totals[metric], metric)} -> ${format(next.after.totals[metric], metric)}`));
      }
      const maximums = M.RESISTS.filter((metric) => next.before.maximum[metric] !== next.after.maximum[metric]);
      if (maximums.length) {
        panel.appendChild(node('h4', '', t('gear.maximum')));
        for (const metric of maximums) panel.appendChild(node('p', 'gear-preview-value',
          `${metricLabel(metric)}: ${format(next.before.maximum[metric])} -> ${format(next.after.maximum[metric])}`));
      }
      if (next.after.incomplete.length) panel.appendChild(node('p', 'gear-warning', `${t('gear.review')}: ${next.after.incomplete.map(metricLabel).join(', ')}`));
    }
    const actions = node('div', 'gear-actions');
    const save = button(t('gear.confirm'), confirm, 'gear-primary'); save.id = 'gear-confirm';
    save.disabled ||= !next || !!next.error;
    actions.append(save, button(t('gear.cancel'), () => { state.pending = []; state.clearSlots.clear(); render(); }));
    panel.appendChild(actions);
    return panel;
  }
  function render() {
    const root = document.getElementById('gear-root');
    if (!root) return;
    if (root.contains(document.activeElement) && document.activeElement.id) state.focusId = document.activeElement.id;
    root.replaceChildren();
    const wrap = node('div', 'gear');
    const notice = node('div', 'gear-notice', state.saving ? t('gear.saving') : state.busy ? t('gear.working') : state.notice);
    notice.id = 'gear-notice'; notice.setAttribute('role', 'status'); notice.setAttribute('aria-live', 'polite');
    if (!state.loadout) {
      wrap.appendChild(notice);
      wrap.appendChild(node('p', state.loadError ? 'gear-warning' : '', state.loadError ? t('gear.error.load', { error: state.loadError }) : t('gear.loading')));
      if (state.loadError) wrap.appendChild(button(t('gear.retry'), () => { loading = null; load(); render(); }));
      root.appendChild(wrap);
      if (!loading) load();
      return;
    }
    const toolbar = node('header', 'gear-toolbar');
    toolbar.appendChild(weaponSetControl());
    toolbar.appendChild(node('span', 'gear-toolbar-target', label(state.selected)));
    const pasteSelected = button(t('gear.paste'), () => paste(), 'gear-primary');
    pasteSelected.id = 'gear-paste-selected';
    pasteSelected.setAttribute('aria-label', t('gear.paste_selected', { slot: label(state.selected) }));
    pasteSelected.title = t('gear.slot_paste_help');
    toolbar.appendChild(pasteSelected);
    const bulkButton = button(t('gear.bulk_short'), () => {
      state.bulkOpen = !state.bulkOpen; render();
      if (state.bulkOpen) document.getElementById('gear-import-text')?.focus();
    });
    bulkButton.id = 'gear-bulk-toggle';
    bulkButton.setAttribute('aria-expanded', String(state.bulkOpen));
    bulkButton.setAttribute('aria-controls', 'gear-bulk-import');
    toolbar.appendChild(bulkButton);
    const help = node('details', 'gear-help');
    help.append(node('summary', '', t('gear.help')), node('p', 'gear-sub', t('gear.compact_help')));
    toolbar.append(help, notice);
    wrap.appendChild(toolbar);
    const importer = node('details', 'gear-panel gear-import');
    importer.id = 'gear-bulk-import';
    importer.open = state.bulkOpen;
    importer.hidden = !state.bulkOpen;
    importer.addEventListener('toggle', () => {
      if (!importer.isConnected) return;
      state.bulkOpen = importer.open;
      importer.hidden = !importer.open;
      document.getElementById('gear-bulk-toggle')?.setAttribute('aria-expanded', String(importer.open));
    });
    importer.appendChild(node('summary', '', t('gear.batch')));
    importer.appendChild(node('p', 'gear-sub', t('gear.import_help')));
    const lab = node('label', '', t('gear.text_label'));
    const text = node('textarea', 'gear-text'); text.id = 'gear-import-text'; text.value = state.text; text.maxLength = 300000;
    text.disabled = disabled(); text.addEventListener('input', () => { state.text = text.value; });
    lab.appendChild(text); importer.appendChild(lab);
    const actions = node('div', 'gear-actions');
    actions.append(button(t('gear.paste'), () => paste({ bulk: true })), button(t('gear.review_import'), () => capture(state.text, { bulk: true })));
    importer.appendChild(actions);
    if (state.pending.length) wrap.appendChild(reviewPanel());
    const assessment = M.calculate(state.loadout, state.items);
    const columns = node('div', 'gear-columns');
    const right = node('div', 'gear-right');
    right.append(totals(assessment), inspector(assessment));
    columns.append(paperDoll(assessment), right); wrap.appendChild(columns);
    wrap.appendChild(importer);
    root.appendChild(wrap);
    const focused = state.focusId && document.getElementById(state.focusId);
    if (focused && !focused.disabled) focused.focus({ preventScroll: true });
  }
  window.CharacterGear = { render, capture };
})();
