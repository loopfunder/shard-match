import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { geometry, pose, trayDecoys } from '../src/render.js';
import { loadBoard } from '../tools/desk-check/assembly.mjs';
const read = (p) => readFileSync(p, 'utf8');
test('the published page allowlist includes boards and thumbnails and omits private witnesses', () => {
  const kit = JSON.parse(read('desk/kit.json')),
    workflow = read('.github/workflows/main.yml');
  assert.ok(workflow.includes('cp -R ' + kit.pages.join(' ') + ' _site/'));
  assert.ok(workflow.includes('node tools/registry/' + kit.registry));
  assert.ok(!kit.pages.includes('witnesses'));
  assert.match(
    read('tools/registry/registry-format.mjs'),
    /makeThumbs\(index\)/,
  );
});
test('small self-contained thumbnail and reversible bench pose for each original fixture', () => {
  for (const id of ['m001', 'm002', 'm003']) {
    const p = JSON.parse(read('test/fixtures/' + id + '.json')),
      board = loadBoard(p.board);
    for (const [i, part] of geometry(board, p).entries()) {
      assert.ok(!pose(part, 0, i).includes('NaN'));
      assert.notEqual(pose(part, 0, i), pose(part, 1, i));
    }
    assert.equal(trayDecoys(board).length, board.foreign);
  }
});
import { makeThumbs } from '../tools/make-thumbs.mjs';
import { buildAllItems } from '../tools/desk-check/make-items.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
test('all thumbnail classes regenerate under budget independently of the live inventory', (t) => {
  const dir = mkdtempSync('scratch-test-'),
    destination = pathToFileURL(resolve(dir) + '/');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const items = buildAllItems(),
    pieces = items
      .slice(0, 3)
      .map((i) => JSON.parse(read('test/fixtures/' + i.item_id + '.json')));
  makeThumbs({ pieces, slots: items.slice(3) }, destination);
  for (const item of items) {
    const path = dir + '/' + item.detail.preview;
    assert.ok(statSync(path).size < 20000);
    assert.match(read(path), /data:image\/png;base64,/);
  }
});
test('the studio records retain the three commissioned extents and seam counts', () => {
  for (const [id, k, j] of [
    ['m001', 18, 26],
    ['m002', 28, 41],
    ['m003', 35, 54],
  ]) {
    const p = JSON.parse(read('test/fixtures/' + id + '.json'));
    assert.deepEqual([p.placements.length, p.joins.length], [k, j]);
    assert.ok(loadBoard(p.board).shards.some((s) => s.edges.length > 4));
  }
});
