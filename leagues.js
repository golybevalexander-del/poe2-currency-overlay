'use strict';

const permanent = (name) => /^(Standard|Hardcore)$/i.test(name);
const hardcore = (name) => /^HC |hardcore/i.test(name);

function leagueList(scout, trade) {
  const rows = new Map((scout || []).filter((l) => typeof l.Value === 'string').map((l) => [l.Value, { ...l }]));
  const ids = (trade || []).filter((id) => typeof id === 'string' && id);
  if (ids.length) {
    const active = new Set(ids);
    for (const row of rows.values()) row.IsCurrent = !!row.IsCurrent && active.has(row.Value);
    const current = ids.find((id) => !permanent(id) && !hardcore(id));
    for (const id of ids) {
      const row = rows.get(id) || { Value: id };
      row.IsCurrent = row.IsCurrent || id === current || id === `HC ${current}`;
      rows.set(id, row);
    }
  }
  return [...rows.values()].sort((a, b) => Number(!!b.IsCurrent) - Number(!!a.IsCurrent)
    || Number(hardcore(a.Value)) - Number(hardcore(b.Value)));
}

module.exports = { leagueList };
