import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { checkAgainstBase, loadBoard } from '../tools/desk-check/assembly.mjs';
import { certifyUniqueMates } from '../tools/desk-check/tray-mates.mjs';

function assertAuditRejection(id, reason, cwd = process.cwd()) {
  const result = spawnSync(process.execPath, [
    'tools/desk-check/assembly.mjs', resolve(`test/fixtures/audit/${id}.json`),
  ], { cwd, encoding: 'utf8', timeout: 6000 });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout.trim(), `REJECTED: ${reason}`);
}

for (const [id, floor] of [['m013', 12], ['m023', 13]]) {
  test(`${id} rejects the complete Grand Cartouche submission from the audit`, () => {
    assertAuditRejection(id, `s044:0/s111:2 matches 11/16 colours, needs ${floor}/16`);
  });

  const path = `witnesses/${id}.json`;
  test(`${id} accepts the honest survey at the same tier`, { skip: !existsSync(path) }, () => {
    const { piece } = checkAgainstBase({
      text: readFileSync(path, 'utf8'), itemId: id, specs: 'desk/items', existing: 'assemblies',
    });
    assert.equal(piece.id, id);
  });
}

test('the checker rejects both audit files even with the original Grand Cartouche pigment data', t => {
  const fixture = mkdtempSync(join(tmpdir(), 'shard-match-tray-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const path of ['package.json', 'assemblies', 'boards', 'desk', 'tools/desk-check', 'src/geometry.js'])
    cpSync(path, join(fixture, path), { recursive: true });
  const board = structuredClone(loadBoard('grand-cartouche'));
  const openFracture = board.shards.find(shard => shard.id === 's044').edges[0];
  openFracture.band = '998888888877d777';
  writeFileSync(join(fixture, 'boards/grand-cartouche.json'), JSON.stringify(board));
  const reason = 'tray grand-cartouche fracture s111:2 has multiple eligible mates (s044:0 and s133:0) at 12/16 colours';
  assertAuditRejection('m013', reason, fixture);
  assertAuditRejection('m023', reason, fixture);
});

test('fracture mate certification accepts the exact work budget and rejects the next shard', () => {
  const corners = [[0, 0], [6, 0], [6, 6], [0, 6]];
  const edges = corners.map(([x, y], index) => {
    const [u, v] = corners[(index + 1) % corners.length];
    return {
      points: Array.from({ length: 4 }, (_, i) => [x + i * (u - x) / 3, y + i * (v - y) / 3]),
      band: '0123456789abcdef',
    };
  });
  // Each of the 256 endpoints finds all 256 shapes after rotation. The
  // asymmetric bands never match when reversed, so every bucket is visited.
  const board = {
    name: 'budget-tray',
    shards: Array.from({ length: 64 }, (_, i) => ({ id: `s${i}`, edges })),
  };
  assert.doesNotThrow(() => certifyUniqueMates(board));
  board.shards.push({ id: 's64', edges });
  assert.throws(() => certifyUniqueMates(board), {
    message: 'tray budget-tray exceeds the 65536 fracture mate candidate budget',
  });
});
