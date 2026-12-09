'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildMovers, PAYMENTS, categories } = require('./movers');
const { BarterService } = require('./service');
const model = require('../renderer/market-movers-model');
const E = PAYMENTS[0].id, C = PAYMENTS[1].id, D = PAYMENTS[2].id;
const X = 'Metadata/Items/Gems/SkillGemUncut18', T = 200000 * 3600;
const market = (a, b, qa, qb, id = `${a}|${b}`, league = 'Standard') => ({
  league, market_id: id, market_pair: [a, b], volume_traded: { [a]: qa, [b]: qb }
});
const hour = (offset, markets) => ({ hour: T - offset * 3600, fetchedAt: 123, markets });
const series = (a = D, b = X, prior = 2, recent = 6) => Array.from({ length: 27 }, (_, i) =>
  hour(i + 1, [market(a, b, 1, i < 3 ? recent : prior)]));
const row = (result, payment = 'divine', target = X) =>
  result.lists.find((list) => list.payment.key === payment).rows.find((item) => item.target.id === target);

test('exact non-overlapping windows use hourly medians, exact latest hour and payment turnover', () => {
  const hours = series();
  hours[0].markets = [market(X, D, 20, 2), market(D, X, 1, 4, 'second')];
  hours.push(hour(0, [market(D, X, 1, 1000)]), hour(28, [market(D, X, 1, 1000)]));
  const result = row(buildMovers(hours, 'Standard', T));
  assert.equal(result.prior, 2);
  assert.equal(result.recent, 6);
  assert.equal(result.latest, 8);
  assert.equal(result.gainPct, 200);
  assert.equal(result.turnover, 5);
  assert.equal(result.priorHours, 24);
  assert.equal(result.recentHours, 3);
  assert.equal(result.records.length, 28);
});
test('deduplicates canonical market IDs per hour, isolates leagues and ignores invalid traded quantities', () => {
  const hours = series();
  const duplicate = hours[0].markets[0];
  hours[0].markets.push(duplicate, market(X, D, 6, 1, duplicate.market_id),
    market(D, X, 1, 10000, 'other-league', 'Other'), market(D, X, 0, 900, 'zero'),
    market(D, X, null, 900, 'missing'));
  hours.push(hours[0]);
  const result = row(buildMovers(hours, 'Standard', T));
  assert.equal(result.recent, 6);
  assert.equal(result.turnover, 3);
  assert.equal(result.latest, 6);
  assert.equal(result.records.length, 29);
});
test('missing latest hour is not replaced; isolated fills and thin baseline cannot rank', () => {
  const hours = series().slice(1);
  const result = row(buildMovers(hours, 'Standard', T));
  assert.equal(result.latest, null);
  assert.equal(result.eligible, false);
  const thin = row(buildMovers(series().slice(0, 8), 'Standard', T));
  assert.equal(thin.priorHours, 5);
  assert.equal(thin.eligible, false);
});
test('Exalted remains eligible; normalization uses per-hour benchmarks and never vetoes rows', () => {
  const hours = series(D, E, 100, 200);
  for (const h of hours) h.markets.push(market(D, X, 1, h.hour >= T - 3 * 3600 ? 8 : 2));
  const result = buildMovers(hours, 'Standard', T), ex = row(result, 'divine', E);
  assert.equal(ex.exaltedContext.gainPct, 0);
  assert.equal(ex.eligible, true);
  assert.equal(row(result).exaltedContext.gainPct, 100);
  assert.ok(model.rank(result.lists[2].rows, 'divine', model.defaults()).some((r) => r.target.id === E));
});
test('filters known categories and exact gem levels before ranking; preserves unresolved recorded endpoints by default', () => {
  const result = buildMovers(series(), 'Standard', T), candidate = row(result);
  assert.equal(candidate.classification.level, 18);
  const unknown = { ...candidate, target: { id: 'Metadata/Unknown', text: 'Unknown' }, classification: null, gainPct: 1000 };
  const preferences = model.defaults();
  assert.equal(model.rank([candidate, unknown], 'divine', preferences).length, 2);
  preferences.gemBand = '1-5';
  assert.deepEqual(model.rank([candidate, unknown], 'divine', preferences).map((r) => r.target.id), ['Metadata/Unknown']);
  preferences.sections = []; preferences.includeUnclassified = false;
  assert.equal(model.rank([candidate, unknown], 'divine', preferences).length, 0);
});
test('filters the complete candidate pool before limiting a payment list to ten rows', () => {
  const candidate = row(buildMovers(series(), 'Standard', T));
  const excluded = Array.from({ length: 12 }, (_, i) => ({
    ...candidate, target: { id: `Metadata/Unknown${i}`, text: `Unknown ${i}` },
    classification: null, gainPct: 1000 + i
  }));
  const preferences = model.defaults();
  preferences.includeUnclassified = false;
  assert.deepEqual(model.rank([...excluded, candidate], 'divine', preferences).map((r) => r.target.id), [X]);
  preferences.includeUnclassified = true;
  assert.equal(model.rank([...excluded, candidate], 'divine', preferences).length, 10);
});
test('the final gem tier includes levels 16 through 20 and migrates the former overlapping tier', () => {
  const preferences = model.settings({ gemBand: '18-20' }, categories);
  assert.equal(preferences.gemBand, '16-20');
  const candidate = row(buildMovers(series(), 'Standard', T));
  const candidates = [15, 16, 17, 18, 19, 20, 21].map((level) => ({
    ...candidate, target: { id: `Metadata/Gem${level}`, text: `Gem ${level}` },
    classification: { ...candidate.classification, level }
  }));
  assert.deepEqual(model.rank(candidates, 'divine', preferences).map((r) => r.classification.level), [16, 17, 18, 19, 20]);
  assert.throws(() => model.settings({ gemBand: '21-25' }, categories));
});
test('budgets are independent native units, allow hundreds and thousands, and do not require Divine conversion', () => {
  const preferences = model.settings({ budgets: { exalted: { min: 100, max: 12500 } } }, categories);
  assert.equal(preferences.budgets.exalted.max, 12500);
  assert.deepEqual(preferences.budgets.divine, { min: 1, max: 5 });
  const candidate = row(buildMovers(series(E, X, 0.00001, 0.0001), 'Standard', T), 'exalted');
  assert.equal(model.rank([candidate], 'exalted', preferences).length, 1);
  preferences.budgets.exalted.max = 9999;
  assert.equal(model.rank([candidate], 'exalted', preferences).length, 0);
  for (const bad of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => model.settings({ budgets: { exalted: { min: 1, max: bad } } }, categories));
  }
  assert.throws(() => model.settings({ currencies: ['mirror'] }, categories));
  assert.throws(() => model.settings({ sections: ['invented'] }, categories));
});
test('service requests exactly 27 completed hours and never substitutes an older cached window', async () => {
  const requested = [], service = new BarterService({
    async hour(h) { requested.push(h); throw new Error('offline'); },
    async cached() { throw new Error('Older fallback must not be used'); },
    async prune() {}
  }, { now: () => T * 1000, fetchImpl: async () => ({ ok: true, json: async () => [] }) });
  const result = await service.movers({ league: 'Standard' });
  assert.equal(requested.length, 27);
  assert.equal(Math.max(...requested), T - 3600);
  assert.equal(Math.min(...requested), T - 27 * 3600);
  assert.equal(result.unavailable, true);
  assert.equal(result.partial, true);
  assert.equal(result.errors.length, 27);
  await assert.rejects(service.query({ league: 'Standard', hours: 27 }), /3 or 24/);
});
