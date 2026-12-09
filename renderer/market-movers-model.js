'use strict';
(function (root, factory) {
  const search = typeof module === 'object' && module.exports ? require('./direct-barter-search') : root.BarterSearch;
  const api = factory(search);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MoversModel = api;
})(typeof window === 'object' ? window : globalThis, function (search) {
  const currencies = ['exalted', 'chaos', 'divine'];
  const bands = ['all', '1-5', '6-10', '11-15', '16-20'];
  function defaults() {
    return {
      currencies: [...currencies], sections: null, includeUnclassified: true, gemBand: 'all',
      budgets: { exalted: { min: 100, max: 500 }, chaos: { min: 10, max: 50 }, divine: { min: 1, max: 5 } }
    };
  }
  function settings(value, categories) {
    const result = defaults();
    if (value == null) return result;
    if (typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Market Movers settings');
    if (value.currencies !== undefined) {
      if (!Array.isArray(value.currencies) || value.currencies.some((key) => !currencies.includes(key))) {
        throw new Error('Invalid Market Movers payment currencies');
      }
      result.currencies = currencies.filter((key) => value.currencies.includes(key));
    }
    if (value.sections !== undefined && value.sections !== null) {
      const known = new Set(categories.flatMap((category) => category.sections.map((section) => section.key)));
      if (!Array.isArray(value.sections) || value.sections.some((key) => !known.has(key))) {
        throw new Error('Invalid Market Movers category selection');
      }
      result.sections = [...new Set(value.sections)];
    }
    if (value.includeUnclassified !== undefined) {
      if (typeof value.includeUnclassified !== 'boolean') throw new Error('Invalid unclassified-item selection');
      result.includeUnclassified = value.includeUnclassified;
    }
    if (value.gemBand !== undefined) {
      const band = value.gemBand === '18-20' ? '16-20' : value.gemBand;
      if (!bands.includes(band)) throw new Error('Invalid Market Movers gem levels');
      result.gemBand = band;
    }
    if (value.budgets !== undefined) {
      if (!value.budgets || typeof value.budgets !== 'object' || Array.isArray(value.budgets) ||
          Object.keys(value.budgets).some((key) => !currencies.includes(key))) throw new Error('Invalid Market Movers budgets');
      for (const key of currencies) {
        const budget = value.budgets[key];
        if (budget === undefined) continue;
        if (!budget || !Number.isSafeInteger(budget.min) || !Number.isSafeInteger(budget.max) ||
            budget.min <= 0 || budget.max < budget.min) throw new Error('Use positive whole budgets with minimum <= maximum');
        result.budgets[key] = { min: budget.min, max: budget.max };
      }
    }
    return result;
  }
  function rank(rows, currency, preferences, query = '') {
    const selected = preferences.sections == null ? null : new Set(preferences.sections);
    const band = preferences.gemBand === 'all' ? null : preferences.gemBand.split('-').map(Number);
    return rows.filter((row) => {
      if (!row.eligible || !(row.gainPct > 0) || !Number.isFinite(row.gainPct)) return false;
      if (!row.classification) {
        if (!preferences.includeUnclassified) return false;
      } else if (selected && !selected.has(row.classification.sectionKey)) return false;
      if (band && row.classification && row.classification.level != null &&
          (row.classification.level < band[0] || row.classification.level > band[1])) return false;
      if (!(row.recent > 0) || !Number.isFinite(row.recent) ||
          1 / row.recent > preferences.budgets[currency].max) return false;
      return search.score(row.target, query) != null;
    }).sort((a, b) => b.gainPct - a.gainPct ||
      a.target.text.localeCompare(b.target.text) || a.target.id.localeCompare(b.target.id)).slice(0, 10);
  }
  return { currencies, bands, defaults, settings, rank };
});
