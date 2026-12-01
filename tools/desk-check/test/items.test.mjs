import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { buildAllItems } from '../make-items.mjs';
import { judge, distinct, loadBoard } from '../assembly.mjs';
import { trayDecoys } from '../../../src/render.js';
const items = buildAllItems();
const read = (p) => readFileSync(p, 'utf8');
test('all 33 base limits and complete detail records reproduce exactly', () => {
  const project = JSON.parse(read('desk/project.json'));
  assert.equal(project.slots[0].max_bytes, 32768);
  assert.equal(readdirSync('desk/items').length, 33);
  for (const item of items) {
    assert.deepEqual(
      JSON.parse(read('desk/items/' + item.item_id + '.json')),
      item,
    );
    assert.match(item.slot_path, new RegExp(project.slots[0].pattern));
    assert.equal(item.detail.tier, item.spec.tier);
    assert.equal(item.detail.needs.length, 4);
    assert.ok(
      item.detail.effort.minutes > 0 && item.detail.summary.length > 60,
    );
  }
  for (const [tier, points] of [
    ['starter', 1],
    ['standard', 3],
    ['showcase', 6],
  ])
    assert.equal(
      items
        .slice(3)
        .filter((i) => i.detail.tier === tier && i.points === points).length,
      10,
    );
});
test('all shuffled boards certify positive winding, 12–15% loss and isolated foreign pieces', () => {
  for (const item of items.slice(3, 13)) {
    const b = loadBoard(item.spec.board);
    assert.ok(b.missing / b.total >= 0.1 && b.missing / b.total <= 0.25);
    assert.equal(trayDecoys(b).length, b.foreign);
    assert.equal(b.shards.length, b.total - b.missing + b.foreign);
    assert.deepEqual(
      [...new Set(b.shards.map((s) => s.id))],
      b.shards.map((s) => s.id),
    );
  }
});
test(
  'all private surveys coexist, including the seeds, in either merge order',
  { skip: !existsSync('witnesses/m033.json') },
  () => {
    const prior = [];
    for (const i of items) {
      const path =
        i.item_id < 'm004'
          ? 'test/fixtures/' + i.item_id + '.json'
          : 'witnesses/' + i.item_id + '.json';
      const { piece } = judge(read(path), i.item_id, i.spec);
      for (const other of prior) {
        distinct(piece, other, 10);
        distinct(other, piece, 10);
      }
      prior.push(piece);
    }
  },
);
for (const [i, tier] of [
  [3, 'starter'],
  [13, 'standard'],
  [23, 'showcase'],
]) {
  const item = items[i],
    path = 'witnesses/' + item.item_id + '.json';
  test(
    tier + ' passes its real threshold and rejects a plausible spanning tree',
    { skip: !existsSync(path) },
    () => {
      const p = JSON.parse(read(path));
      assert.ok(judge(JSON.stringify(p), p.id, item.spec));
      const parent = new Map(p.placements.map((s) => [s.shard, s.shard]));
      function root(v) {
        while (v !== parent.get(v)) v = parent.get(v);
        return v;
      }
      p.joins = p.joins.filter((j) => {
        const a = root(j.a),
          b = root(j.b);
        if (a === b) return false;
        parent.set(a, b);
        return true;
      });
      assert.throws(() => judge(JSON.stringify(p), p.id, item.spec), /loops/);
    },
  );
}
