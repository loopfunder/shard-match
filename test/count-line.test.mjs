import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveCounts, countLine } from '../src/counts.js';

const founders = ['m001', 'm002', 'm003'].map(id => ({ id }));
const contributed = ['m014', 'm016', 'm018', 'm024', 'm029'].map(id => ({ id }));
const index = { slots: [{ item_id: 'm004' }, { item_id: 'm005' }], briefs: contributed.map(p => ({ item_id: p.id })) };
const ids = Array.from({ length: 30 }, (_, i) => 'm' + String(i + 4).padStart(3, '0'));
const board = {
  project: { slug: 'shard-match' },
  counters: { open: 25, taken: 0, merged: 5 },
  items: ids.map(item_id => ({ item_id, state: contributed.some(p => p.id === item_id) ? 'merged' : 'open' })),
};

test('the count line separates founding plates from contributors and takes open and tickets from the desk', () => {
  const counts = archiveCounts(index, [...founders, ...contributed], board);
  assert.deepEqual(counts, { founding: 3, contributors: 5, built: 8, open: 25, tickets: 30 });
  assert.equal(countLine(counts), '8 restorations: 3 founding, 5 by contributors · 25 open of 30 plate slots');
});

test('a desk merge not yet published still counts from the board, never from a local total', () => {
  const merged = { ...board, counters: { open: 24, merged: 6 } };
  assert.equal(countLine(archiveCounts(index, [...founders, ...contributed], merged)),
    '9 restorations: 3 founding, 6 by contributors · 24 open of 30 plate slots');
});

test('without the desk read the line shows the built part only', () => {
  for (const failed of [null, undefined, { error: 'down' }, { project: { slug: 'other' }, counters: { open: 1, merged: 1 }, items: [] }]) {
    const line = countLine(archiveCounts(index, [...founders, ...contributed], failed));
    assert.equal(line, '8 restorations: 3 founding, 5 by contributors');
    assert.doesNotMatch(line, /open|slot/);
  }
});
