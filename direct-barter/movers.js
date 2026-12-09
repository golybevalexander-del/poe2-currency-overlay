'use strict';
const { scan, ratio, resolveItem } = require('./scanner');
const snapshot = require('./movers-categories.json');
const mapping = require('../cx-map.json');
const catalog = require('../cx-catalog.json');

const PAYMENTS = [
  { key: 'exalted', id: 'Metadata/Items/Currency/CurrencyAddModToRare' },
  { key: 'chaos', id: 'Metadata/Items/Currency/CurrencyRerollRare' },
  { key: 'divine', id: 'Metadata/Items/Currency/CurrencyModValues' }
];
const categories = snapshot.categories.map((category) => ({
  key: category.key, label: category.label,
  sections: category.sections.map((section) => ({ key: section.key, label: section.label, count: section.items.length }))
}));
const classification = new Map(snapshot.categories.flatMap((category) => category.sections.flatMap((section) =>
  section.items.map((item) => [item.id, {
    categoryKey: category.key, category: category.label, sectionKey: section.key,
    section: section.label, level: item.level == null ? null : item.level
  }]))));
const categorySource = {
  url: snapshot.source, retrievedAt: snapshot.retrievedAt,
  sourceSha256: snapshot.sourceSha256, notice: snapshot.notice
};
function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2;
}
function improvement(recent, prior) {
  const change = ratio(prior, recent);
  const percent = change == null ? null : (change - 1) * 100;
  return Number.isFinite(percent) ? percent : null;
}
function windows(endHour) {
  return {
    endHour, recentHours: Array.from({ length: 3 }, (_, i) => endHour - (i + 1) * 3600),
    priorHours: Array.from({ length: 24 }, (_, i) => endHour - (i + 4) * 3600),
    latestHour: endHour - 3600
  };
}
function buildMovers(hours, league, endHour, enrichment = {}) {
  const window = windows(endHour), requested = new Set([...window.recentHours, ...window.priorHours]);
  const recent = new Set(window.recentHours), seenHours = new Set(), rows = new Map(), unknown = new Set();
  for (const hour of hours) {
    if (!requested.has(hour.hour) || seenHours.has(hour.hour)) continue;
    seenHours.add(hour.hour);
    const graph = scan([hour], league, mapping, catalog, enrichment);
    const byPair = new Map(graph.pairs.map((pair) => [JSON.stringify(pair.ids), pair]));
    const hourlyRate = (a, b) => {
      if (a === b) return 1;
      const pair = byPair.get(JSON.stringify([a, b].sort()));
      return pair ? ratio(pair.tradedQuantities[a], pair.tradedQuantities[b]) : null;
    };
    for (const payment of PAYMENTS) {
      const exaltedPerPayment = hourlyRate(payment.id, PAYMENTS[0].id);
      for (const pair of graph.pairs) {
        if (!pair.ids.includes(payment.id)) continue;
        const targetId = pair.ids.find((id) => id !== payment.id), key = JSON.stringify([payment.id, targetId]);
        if (!rows.has(key)) {
          const itemClass = classification.get(targetId) || null;
          if (!itemClass) unknown.add(targetId);
          rows.set(key, {
            paymentKey: payment.key, target: resolveItem(targetId, mapping, catalog, enrichment),
            classification: itemClass, samples: [], records: []
          });
        }
        const row = rows.get(key), rate = hourlyRate(payment.id, targetId);
        row.samples.push({
          hour: hour.hour, rate,
          paymentQuantity: rate == null ? null : pair.tradedQuantities[payment.id],
          targetQuantity: rate == null ? null : pair.tradedQuantities[targetId],
          exaltedNormalized: rate == null ? null : ratio(exaltedPerPayment, rate)
        });
        row.records.push(...pair.records);
      }
    }
  }
  for (const row of rows.values()) {
    const recentSamples = row.samples.filter((sample) => recent.has(sample.hour) && sample.rate != null);
    const priorSamples = row.samples.filter((sample) => !recent.has(sample.hour) && sample.rate != null);
    row.prior = median(priorSamples.map((sample) => sample.rate));
    row.recent = median(recentSamples.map((sample) => sample.rate));
    row.latest = (recentSamples.find((sample) => sample.hour === window.latestHour) || {}).rate ?? null;
    row.priorHours = priorSamples.length;
    row.recentHours = recentSamples.length;
    const turnover = recentSamples.reduce((sum, sample) => sum + sample.paymentQuantity, 0);
    row.turnover = Number.isFinite(turnover) ? turnover : null;
    row.gainPct = improvement(row.recent, row.prior);
    row.eligible = row.recentHours === 3 && row.priorHours >= 6 && row.gainPct != null;
    const normalizedRecent = recentSamples.filter((sample) => sample.exaltedNormalized != null);
    const normalizedPrior = priorSamples.filter((sample) => sample.exaltedNormalized != null);
    const recentMedian = median(normalizedRecent.map((sample) => sample.exaltedNormalized));
    const priorMedian = median(normalizedPrior.map((sample) => sample.exaltedNormalized));
    row.exaltedContext = {
      prior: priorMedian, recent: recentMedian,
      recentHours: normalizedRecent.length, priorHours: normalizedPrior.length,
      gainPct: normalizedRecent.length === 3 && normalizedPrior.length >= 6 ? improvement(recentMedian, priorMedian) : null,
      kind: row.paymentKey === 'exalted' ? 'exalted-unit' : 'payment-benchmark'
    };
  }
  return {
    windows: window, unclassifiedCount: unknown.size,
    lists: PAYMENTS.map((payment) => ({
      payment: { key: payment.key, ...resolveItem(payment.id, mapping, catalog, enrichment) },
      rows: [...rows.values()].filter((row) => row.paymentKey === payment.key)
    }))
  };
}
const options = {
  categories, categorySource,
  payments: PAYMENTS.map((payment) => ({ key: payment.key, ...resolveItem(payment.id, mapping, catalog) }))
};
module.exports = { buildMovers, windows, median, categories, categorySource, PAYMENTS, options };
