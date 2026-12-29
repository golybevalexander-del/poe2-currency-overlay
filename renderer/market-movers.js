'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const text = (key, vars) => window.t(`movers.${key}`, vars);
  const fmt = (n) => n == null ? text('unknown') : new Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(n);
  const utc = (seconds) => new Date(seconds * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
  let mounted = false, options = null, preferences = null, initialization = null, data = null;
  let busy = false, requestId = 0, pending = null, saveQueue = Promise.resolve(), saveError = '', loadError = '';
  let draft = new Set(), draftUnknown = true, activeCategory = 0;
  function el(tag, content, className) {
    const node = document.createElement(tag);
    if (content != null) node.textContent = content;
    if (className) node.className = className;
    return node;
  }
  function button(label, fn, className = 'mini-btn') {
    const node = el('button', label, className); node.type = 'button'; node.addEventListener('click', fn); return node;
  }
  function image(item) {
    const slot = el('span', '?', 'mm-icon-slot'); slot.title = window.t('barter.icon_missing');
    const url = window.exchangeItemIconUrl ? window.exchangeItemIconUrl(item) :
      window.ExchangeItemLookup.icon(item.text, item.apiId, window.EE2, item.icon);
    if (!url || !/^(?:https:\/\/web\.poecdn\.com\/|ee2:\/\/root\/data\/artwork\/)/.test(url)) return slot;
    const img = el('img', null, 'mm-icon'); img.alt = ''; img.src = url;
    img.addEventListener('error', () => { img.remove(); slot.textContent = '?'; slot.title = window.t('barter.icon_missing'); }, { once: true });
    slot.replaceChildren(img); slot.title = ''; return slot;
  }
  function active() {
    return $('tab-movers').classList.contains('active') && (!$('settings') || $('settings').classList.contains('hidden'));
  }
  function warnings() {
    if (!mounted) return;
    const messages = [loadError, saveError].filter(Boolean);
    if (busy) messages.unshift(text('loading'));
    if (data) {
      if (data.unavailable) messages.push(text('unavailable'));
      else if (data.partial) messages.push(text('partial', { covered: data.coveredHours.length }));
      if (data.windows.endHour !== Math.floor(Date.now() / 3600000) * 3600) messages.push(text('stale'));
      messages.push(...data.errors.map((error) => `${error.hour ? utc(error.hour) + ': ' : ''}${error.error}`));
    }
    $('movers-status').textContent = messages.join('\n');
    $('movers-status').classList.toggle('mm-loading', busy);
    $('movers-root').setAttribute('aria-busy', String(busy));
  }
  function save() {
    const value = window.MoversModel.settings(preferences, options.categories);
    saveQueue = saveQueue.then(() => window.api.setMarketMoversSettings(value)).then(() => {
      saveError = ''; warnings();
    }).catch((err) => { saveError = text('save_error', { error: err.message }); warnings(); });
  }
  function mount() {
    if (mounted) return;
    mounted = true;
    const root = $('movers-root'), heading = el('div', null, 'mm-heading'), title = el('div');
    title.append(el('h2', text('tab')), el('p', text('subtitle'), 'mm-subtitle'));
    const context = el('div', '', 'mm-context'); context.id = 'movers-context'; heading.append(title, context); root.append(heading);
    const controls = el('div', null, 'mm-controls'), pay = el('details', null, 'mm-pay'); pay.id = 'movers-pay';
    const summary = el('summary', text('pay_with'), 'mm-control'), count = el('span', '', 'mm-count'); count.id = 'movers-pay-count';
    summary.append(count); pay.append(summary);
    const choices = el('div', null, 'mm-pay-list'); choices.id = 'movers-pay-list'; pay.append(choices); controls.append(pay);
    const categoryButton = button(text('categories'), openPicker, 'mm-control'); categoryButton.id = 'movers-categories'; categoryButton.disabled = true;
    categoryButton.setAttribute('aria-haspopup', 'dialog'); controls.append(categoryButton);
    const levels = el('label', text('levels'), 'mm-control'), select = el('select'); select.id = 'movers-levels'; select.disabled = true;
    for (const band of window.MoversModel.bands) {
      const option = el('option', band === 'all' ? text('all_levels') : band.replace('-', '\u2013')); option.value = band; select.append(option);
    }
    select.addEventListener('change', () => { preferences.gemBand = select.value; renderRows(); save(); }); levels.append(select); controls.append(levels);
    const refresh = button(window.t('barter.refresh'), () => void load()); refresh.id = 'movers-refresh'; controls.append(refresh); root.append(controls);
    const filter = el('input', null, 'mm-search'); filter.id = 'movers-filter'; filter.type = 'search';
    filter.placeholder = text('filter'); filter.setAttribute('aria-label', text('filter')); filter.addEventListener('input', renderRows); root.append(filter);
    const scope = el('div', null, 'mm-scope'), scopeLabel = el('span'); scopeLabel.id = 'movers-scope';
    const jumps = el('nav', '', 'mm-jumps'); jumps.id = 'movers-jumps'; jumps.setAttribute('aria-label', text('jump')); scope.append(scopeLabel, jumps); root.append(scope);
    const status = el('div', '', 'mm-status'); status.id = 'movers-status'; status.setAttribute('role', 'status'); root.append(status);
    const rows = el('div'); rows.id = 'movers-results'; root.append(rows);
    const method = el('details', null, 'mm-method'); method.append(el('summary', text('method')), el('p', text('method_help'))); root.append(method);
    root.append(el('p', text('disclaimer'), 'mm-disclaimer'));
    mountPicker(root);
    document.addEventListener('click', (event) => { if (!pay.contains(event.target)) pay.open = false; });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if ($('movers-picker').open || pay.open) {
        event.preventDefault(); event.stopPropagation();
        if ($('movers-picker').open) $('movers-picker').close();
        else { pay.open = false; summary.focus(); }
      }
    }, true);
  }
  async function initialize() {
    if (options) return;
    if (!initialization) initialization = (async () => {
      const result = await window.api.marketMoversOptions();
      preferences = window.MoversModel.settings(result.settings, result.categories); options = result;
      $('movers-categories').disabled = false; $('movers-levels').disabled = false; $('movers-levels').value = preferences.gemBand;
      renderCurrencies(); renderScope();
    })().finally(() => { initialization = null; });
    return initialization;
  }
  function renderCurrencies() {
    const choices = $('movers-pay-list'); choices.replaceChildren();
    for (const payment of options.payments) {
      const label = el('label', null, 'mm-pay-choice'), input = el('input');
      input.type = 'checkbox'; input.dataset.payment = payment.key; input.checked = preferences.currencies.includes(payment.key);
      input.addEventListener('change', () => {
        preferences.currencies = window.MoversModel.currencies.filter((key) => key === payment.key ? input.checked : preferences.currencies.includes(key));
        renderScope(); renderRows(); save();
      });
      label.append(input, image(payment), el('span', payment.text)); choices.append(label);
    }
    choices.append(el('p', text('pay_help'))); renderScope();
  }
  function renderScope() {
    if (!options) return;
    const selected = preferences.sections == null ? null : new Set(preferences.sections);
    const count = options.categories.filter((c) => !selected || c.sections.some((s) => selected.has(s.key))).length;
    $('movers-pay-count').textContent = `${preferences.currencies.length} / 3`;
    $('movers-categories').textContent = `${text('categories')} \u00b7 ${count} / ${options.categories.length}`;
    $('movers-scope').textContent = `${selected == null && preferences.includeUnclassified ? text('all_categories') : text('scope', { count })} \u00b7 ${text('combined')}`;
    const jumps = $('movers-jumps'); jumps.replaceChildren();
    for (const payment of options.payments.filter((p) => preferences.currencies.includes(p.key))) {
      const link = el('a', payment.text); link.href = `#movers-pay-${payment.key}`; jumps.append(link);
    }
  }
  function budgetControls(payment) {
    const budget = preferences.budgets[payment.key], group = el('div', null, 'mm-budget');
    group.title = text('budget_help', { currency: payment.text }); group.append(el('span', text('budget')));
    for (const field of ['min', 'max']) {
      if (field === 'max') group.append(el('span', '\u2013'));
      const input = el('input'); input.type = 'number'; input.min = '1'; input.step = '1'; input.value = String(budget[field]);
      input.dataset.currency = payment.key; input.dataset.budget = field;
      input.setAttribute('aria-label', text(`budget_${field}`, { currency: payment.text }));
      input.addEventListener('change', () => {
        const n = Number(input.value), next = { ...budget, [field]: n };
        if (!Number.isSafeInteger(n) || n < 1 || next.min > next.max) {
          input.value = String(budget[field]); saveError = text('budget_error'); warnings(); return;
        }
        preferences.budgets[payment.key] = next; saveError = ''; renderRows(); save();
      }); group.append(input);
    }
    group.append(el('span', payment.text)); return group;
  }
  function renderRows() {
    if (!options || !data) return;
    const root = $('movers-results'); root.replaceChildren();
    if (!preferences.currencies.length) { root.append(el('p', text('no_currency'), 'mm-empty')); return; }
    for (const list of data.lists.filter((list) => preferences.currencies.includes(list.payment.key))) {
      const payment = list.payment, rows = window.MoversModel.rank(list.rows, payment.key, preferences, $('movers-filter').value);
      const card = el('section', null, 'mm-card'); card.id = `movers-pay-${payment.key}`;
      const head = el('div', null, 'mm-card-head'), title = el('div', null, 'mm-inline'), name = el('div');
      name.append(el('h3', text('paying', { currency: payment.text })), el('div', text('units', { currency: payment.text }), 'mm-unit'));
      title.append(image(payment), name); head.append(title);
      const tools = el('div', null, 'mm-card-tools'); tools.append(budgetControls(payment), el('span', text('top', { count: rows.length }) + ' \u2193', 'mm-top')); head.append(tools); card.append(head);
      const wrap = el('div', null, 'mm-table-wrap'), table = el('table', null, 'mm-table');
      table.setAttribute('aria-label', text('paying', { currency: payment.text }));
      const header = el('tr');
      for (const key of ['item', 'prior', 'recent', 'latest', 'improvement', 'turnover']) {
        const th = el('th', text(key), key === 'improvement' ? 'mm-gain' : ''); th.scope = 'col';
        if (key === 'prior' || key === 'recent') {
          const hours = key === 'prior' ? data.windows.priorHours : data.windows.recentHours;
          th.title = `${utc(Math.min(...hours))} \u2013 ${utc(Math.max(...hours) + 3600)}`;
        }
        if (key === 'latest') th.append(el('span', new Date(data.windows.latestHour * 1000).toISOString().slice(11, 16) + ' UTC', 'mm-hint'));
        if (key === 'turnover') th.append(el('span', text('turnover_unit', { currency: payment.text }), 'mm-hint'));
        header.append(th);
      }
      const thead = el('thead'); thead.append(header); table.append(thead); const body = el('tbody');
      rows.forEach((row, index) => {
        const tr = el('tr', null, payment.key === 'divine' && row.target.apiId === 'exalted' ? 'mm-exalted' : '');
        const itemCell = el('td'), item = el('div', null, 'mm-item');
        item.title = `${row.target.text}\n${row.classification ? row.classification.category + ' / ' + row.classification.section : text('unclassified')}\n${row.target.id}`;
        item.append(el('span', String(index + 1), 'mm-rank'), image(row.target), el('span', row.target.text, 'mm-name')); itemCell.append(item); tr.append(itemCell);
        for (const key of ['prior', 'recent', 'latest']) {
          const cell = el('td', fmt(row[key]), `mm-${key}`);
          cell.title = text('rate_help', { rate: fmt(row[key]), item: row.target.text, currency: payment.text }); tr.append(cell);
        }
        const gain = el('td', `+${fmt(row.gainPct)}%`, 'mm-gain');
        gain.title = row.exaltedContext.gainPct == null ? text('normalized_unknown') : text('normalized', { change: fmt(row.exaltedContext.gainPct) }); tr.append(gain);
        const volume = el('td', fmt(row.turnover), 'mm-volume');
        volume.title = text('turnover_help', { amount: fmt(row.turnover), currency: payment.text, recent: row.recentHours, prior: row.priorHours }); tr.append(volume); body.append(tr);
      });
      if (!rows.length) { const tr = el('tr'), cell = el('td', text('empty'), 'mm-empty'); cell.colSpan = 6; tr.append(cell); body.append(tr); }
      table.append(body); wrap.append(table); card.append(wrap);
      const foot = el('div', null, 'mm-card-foot'); foot.append(el('span', text('coverage')), el('span', text('not_stock'))); card.append(foot); root.append(card);
    }
  }
  function mountPicker(root) {
    const dialog = el('dialog', null, 'mm-picker'); dialog.id = 'movers-picker'; dialog.setAttribute('aria-labelledby', 'movers-picker-title');
    const head = el('div', null, 'mm-picker-head'), title = el('div'), label = el('h3', text('choose_categories')); label.id = 'movers-picker-title';
    title.append(label, el('p', text('category_help'))); const close = button('\u00d7', () => dialog.close(), 'icon-btn'); close.setAttribute('aria-label', text('cancel')); head.append(title, close); dialog.append(head);
    const tools = el('div', null, 'mm-picker-toolbar'), search = el('input', null, 'mm-search'); search.id = 'movers-category-search'; search.type = 'search'; search.placeholder = text('category_search'); search.setAttribute('aria-label', text('category_search'));
    search.addEventListener('input', () => renderPicker());
    tools.append(search, button(text('select_all'), () => { draft = new Set(allSections()); draftUnknown = true; renderPicker(); }, 'mm-text-button'),
      button(text('clear'), () => { draft.clear(); draftUnknown = false; renderPicker(); }, 'mm-text-button')); dialog.append(tools);
    const body = el('div', null, 'mm-picker-body'), categories = el('div', null, 'mm-category-list'), sections = el('div', null, 'mm-subcategories');
    categories.id = 'movers-category-list'; sections.id = 'movers-subcategories'; body.append(categories, sections); dialog.append(body);
    const unknownLabel = el('label', null, 'mm-unclassified'), unknown = el('input'); unknown.type = 'checkbox'; unknown.id = 'movers-include-unknown';
    unknown.addEventListener('change', () => { draftUnknown = unknown.checked; });
    const unknownText = el('span'); unknownText.id = 'movers-unknown-label'; unknownLabel.append(unknown, unknownText); dialog.append(unknownLabel);
    const foot = el('div', null, 'mm-picker-foot'), count = el('div'); count.id = 'movers-selected-count';
    const actions = el('div', null, 'mm-picker-actions');
    actions.append(button(text('cancel'), () => dialog.close()), button(text('apply'), () => {
      preferences.sections = draft.size === allSections().length ? null : [...draft]; preferences.includeUnclassified = draftUnknown;
      dialog.close(); renderScope(); renderRows(); save();
    }, 'mm-apply')); foot.append(count, actions); dialog.append(foot);
    dialog.append(el('p', text('category_source'), 'mm-source')); root.append(dialog);
  }
  const allSections = () => options.categories.flatMap((category) => category.sections.map((section) => section.key));
  function openPicker() {
    if (!options) return;
    draft = new Set(preferences.sections == null ? allSections() : preferences.sections); draftUnknown = preferences.includeUnclassified;
    $('movers-category-search').value = ''; renderPicker(); $('movers-picker').showModal();
  }
  function renderPicker(focusKey) {
    const query = $('movers-category-search').value.trim().toLowerCase();
    const visible = options.categories.map((category, index) => ({ category, index })).filter(({ category }) =>
      [category.label, ...category.sections.map((s) => s.label)].join(' ').toLowerCase().includes(query));
    if (visible.length && !visible.some(({ index }) => index === activeCategory)) activeCategory = visible[0].index;
    const list = $('movers-category-list'); list.replaceChildren();
    for (const { category, index } of visible) {
      const row = el('div', null, `mm-category${index === activeCategory ? ' active' : ''}`), input = el('input');
      const count = category.sections.filter((section) => draft.has(section.key)).length;
      input.type = 'checkbox'; input.checked = count === category.sections.length; input.indeterminate = count > 0 && !input.checked;
      input.dataset.focusKey = `parent-${index}`; input.setAttribute('aria-label', category.label);
      input.addEventListener('change', () => {
        category.sections.forEach((section) => input.checked ? draft.add(section.key) : draft.delete(section.key)); renderPicker(input.dataset.focusKey);
      });
      const choose = button(category.label, () => { activeCategory = index; renderPicker(`category-${index}`); }, '');
      choose.dataset.focusKey = `category-${index}`; choose.setAttribute('aria-pressed', String(index === activeCategory));
      row.append(input, choose, el('span', String(category.sections.reduce((n, section) => n + section.count, 0)), 'mm-size')); list.append(row);
    }
    const sections = $('movers-subcategories'); sections.replaceChildren();
    if (!visible.length) sections.append(el('p', text('no_categories'), 'mm-picker-note'));
    else {
      const category = options.categories[activeCategory]; sections.append(el('h4', category.label), el('p', text('subsections'), 'mm-picker-note'));
      category.sections.forEach((section, index) => {
        const label = el('label', null, 'mm-section-option'), input = el('input'); input.type = 'checkbox'; input.checked = draft.has(section.key);
        input.dataset.section = section.key; input.dataset.focusKey = `section-${activeCategory}-${index}`;
        input.addEventListener('change', () => { input.checked ? draft.add(section.key) : draft.delete(section.key); renderPicker(input.dataset.focusKey); });
        label.append(input, el('span', section.label), el('span', String(section.count), 'mm-size')); sections.append(label);
      });
    }
    $('movers-include-unknown').checked = draftUnknown;
    $('movers-unknown-label').textContent = text('include_unclassified', { count: fmt(data ? data.unclassifiedCount : null) });
    let total = 0, selected = 0;
    for (const category of options.categories) for (const section of category.sections) {
      total += section.count; if (draft.has(section.key)) selected += section.count;
    }
    $('movers-selected-count').replaceChildren(el('span', text('selected_items', { selected, total })), el('small', text('category_counts')));
    if (focusKey) {
      const node = $('movers-picker').querySelector(`[data-focus-key="${focusKey}"]`); if (node) node.focus();
    }
  }
  function load() {
    mount(); if (busy) return pending;
    const token = ++requestId; busy = true; data = null; loadError = '';
    $('movers-results').replaceChildren(); $('movers-context').textContent = ''; $('movers-refresh').disabled = true; warnings();
    pending = (async () => {
      try {
        await initialize(); if (token !== requestId) return;
        const result = await window.api.marketMovers(); if (token !== requestId) return;
        if (result.error) throw new Error(result.error);
        if (window.ItemTab && window.ItemTab.prepareExchangeLookup) {
          try { await window.ItemTab.prepareExchangeLookup(); }
          catch (err) { result.errors.push({ source: 'icons', error: err.message }); }
        }
        if (token !== requestId) return;
        data = result; renderCurrencies(); renderRows();
        $('movers-context').textContent = text('context', { league: data.league, time: utc(data.windows.endHour) });
      } catch (err) { if (token === requestId) loadError = text('error', { error: err.message }); }
      finally {
        if (token === requestId) { busy = false; $('movers-refresh').disabled = false; warnings(); }
      }
    })();
    return pending;
  }
  window.MarketMovers = {
    active,
    render() {
      if (!busy && (!data || data.windows.endHour !== Math.floor(Date.now() / 3600000) * 3600)) return load();
    },
    refresh() { if (mounted) return load(); },
    deactivate() {
      if (!mounted) return;
      $('movers-pay').open = false; if ($('movers-picker').open) $('movers-picker').close();
    },
    leagueChanged() {
      ++requestId; busy = false; data = null;
      if (mounted) {
        $('movers-results').replaceChildren(); $('movers-context').textContent = ''; $('movers-refresh').disabled = false; warnings();
        if (active()) return load();
      }
    }
  };
  window.api.onLeagueAutoChanged(() => window.MarketMovers.leagueChanged());
  window.api.onShown(() => { if (active()) window.MarketMovers.render(); });
})();
