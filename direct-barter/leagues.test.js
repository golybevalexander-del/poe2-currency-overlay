'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { leagueList } = require('../leagues');

test('GGG supplies Conquerors before Scout indexes the new league', () => {
  const rows = leagueList([{ Value: 'Forbidden Rites', IsCurrent: true }], [
    'Conquerors of Wraeclast', 'HC Conquerors of Wraeclast', 'Standard', 'Hardcore'
  ]);
  assert.equal(rows[0].Value, 'Conquerors of Wraeclast');
  assert.equal(rows[0].IsCurrent, true);
  assert.equal(rows.find((r) => r.Value === 'Forbidden Rites').IsCurrent, false);
  assert.equal(rows.find((r) => r.Value === 'HC Conquerors of Wraeclast').IsCurrent, true);
  assert.equal(rows.find((r) => r.Value === 'Standard').IsCurrent, false);
});

test('league providers fail independently without inventing a seasonal league', () => {
  assert.equal(leagueList([{ Value: 'Conquerors of Wraeclast', IsCurrent: true }], [])[0].IsCurrent, true);
  assert.deepEqual(leagueList([], ['Standard', 'Hardcore']).map((r) => !!r.IsCurrent), [false, false]);
  assert.deepEqual(leagueList([], []), []);
});
