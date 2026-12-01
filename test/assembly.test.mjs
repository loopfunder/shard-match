import assert from 'node:assert/strict';
import test from 'node:test';
import {
  readFileSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  judge,
  distinct,
  loadSpec,
  loadBoard,
  checkAgainstBase,
} from '../tools/desk-check/assembly.mjs';
const seed = JSON.parse(readFileSync('test/fixtures/m001.json')),
  spec = loadSpec('desk/items', seed.id);
const run = (p, s = spec, b) => judge(JSON.stringify(p), seed.id, s, b);
for (const [name, edit, reason] of [
  ['extra field', (p) => (p.author = 'forged'), /requires exactly/],
  ['wrong board', (p) => (p.board = '../boards/foo'), /id and board/],
  ['wrong id', (p) => (p.id = 'm034'), /id and board/],
  ['markup title', (p) => (p.title = '<i>Map</i>'), /title/],
  [
    'hidden title character',
    (p) => (p.title = 'Original\u200bsurvey'),
    /title/,
  ],
  ['absurd numeric value', (p) => (p.placements[0].y = 1e24), /integer/],
  ['fractional coordinate', (p) => (p.placements[0].x = 0.1), /integer/],
  [
    'unsupported rotation',
    (p) => (p.placements[0].angle_mdeg = 45000),
    /quarter turn/,
  ],
  ['unknown shard', (p) => (p.placements[0].shard = 's999'), /known shard/],
  ['duplicate shard', (p) => (p.placements[0] = p.placements[1]), /once/],
  [
    'placement extra key',
    (p) => (p.placements[0].scale = 2),
    /placement requires/,
  ],
  ['short survey', (p) => p.placements.pop(), /placed/],
  [
    'large join list',
    (p) => (p.joins = Array(321).fill(p.joins[0])),
    /too large/,
  ],
  ['reused edge', (p) => p.joins.push(p.joins[0]), /twice/],
  ['absent joined shard', (p) => (p.joins[0].a = 's999'), /two different/],
  ['self join', (p) => (p.joins[0].a = p.joins[0].b), /two different/],
  ['edge index range', (p) => (p.joins[0].edge_a = 8), /edge index/],
  ['join extra key', (p) => (p.joins[0].distance = 0), /join requires/],
  ['disconnected fragments', (p) => (p.joins = []), /connected/],
  ['translated away', (p) => (p.placements[0].x += 4000), /align all reversed/],
  [
    'coincident interiors',
    (p) => {
      const [t, u] = p.placements,
        b = loadBoard(p.board),
        center = (id) => b.shards.find((s) => s.id === id).center;
      const r = ([x, y], a) =>
        [
          [x, y],
          [-y, x],
          [-x, -y],
          [y, -x],
        ][a / 90000];
      const [x, y] = r(center(t.shard), t.angle_mdeg),
        [a, c] = r(center(u.shard), u.angle_mdeg);
      t.x = u.x + a - x;
      t.y = u.y + c - y;
    },
    /overlap/,
  ],
])
  test(name, () => {
    const p = structuredClone(seed);
    edit(p);
    assert.throws(() => run(p), reason);
  });
test('ambiguous JSON, dangerous keys, trailing data, depth and byte limits fail closed', () => {
  const text = JSON.stringify(seed);
  for (const [data, re] of [
    [text.replace('"id":', '"id":"m001","id":'), /duplicate/],
    ['{"__proto__":1}', /forbidden/],
    [text + ' 0', /trailing/],
    ['[[[[1]]]]', /nesting/],
    [' '.repeat(32769), /too large/],
    [text.replace('"x":', '"x":1e999,"z":'), /integer|range/],
  ])
    assert.throws(() => judge(data, seed.id, spec), re);
});
test('rejects borders, false colours and changed bend even when endpoints land', () => {
  const j = seed.joins[0];
  for (const [edit, reason] of [
    [(e) => (e.border = true), /frame edge/],
    [(e) => (e.band = 'ffffffffffffffff'), /colours/],
    [(e) => e.points[1][0]++, /align all reversed|overlap/],
  ]) {
    const b = structuredClone(loadBoard(spec.board));
    edit(b.shards.find((s) => s.id === j.a).edges[j.edge_a]);
    assert.throws(() => run(seed, spec, b), reason);
  }
});
test('distance, length and reserved assignments are independently enforced', () => {
  const m = run(seed);
  assert.throws(
    () => run(seed, { ...spec, min_seam_mm: Math.ceil(m.stats.seam) + 1 }),
    /mm verified/,
  );
  assert.throws(
    () => run(seed, { ...spec, survey: 's999:0' }),
    /assigned survey/,
  );
  const b = structuredClone(loadBoard(spec.board));
  b.surveys.m033 = seed.joins[0].a + ':' + seed.joins[0].edge_a;
  assert.throws(() => run(seed, spec, b), /unrecorded/);
  const reverse = structuredClone(seed);
  reverse.joins = reverse.joins
    .toReversed()
    .map((j) => ({ a: j.b, b: j.a, edge_a: j.edge_b, edge_b: j.edge_a }));
  reverse.title = 'Rotated exhibit';
  assert.throws(() => distinct(seed, reverse, 10), /unique seam/);
  reverse.joins.pop();
  assert.throws(() => distinct(reverse, seed, 10), /unique seam/);
  const near = structuredClone(seed);
  near.joins[0].edge_a = 99;
  assert.throws(() => distinct(near, seed, 10), /10% distance/);
});
test('a rigid change of coordinates preserves every score', () => {
  const p = structuredClone(seed);
  for (const q of p.placements) {
    [q.x, q.y] = [9999 - q.y, 10000 + q.x];
    q.angle_mdeg = (q.angle_mdeg + 90000) % 360000;
  }
  assert.deepEqual(run(p).stats, run(seed).stats);
});
function sandbox(t) {
  const dir = mkdtempSync('scratch-test-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function cli(args) {
  return spawnSync(
    process.execPath,
    ['tools/desk-check/assembly.mjs', ...args],
    { encoding: 'utf8' },
  );
}
test('bounded file, invalid UTF-8, BOM, symlink and corrupt base inventory are rejected', (t) => {
  const dir = sandbox(t),
    path = dir + '/m001.json';
  for (const [data, re] of [
    [Buffer.alloc(32769), /too large/],
    [Buffer.from([255]), /UTF-8/],
    [Buffer.from([239, 187, 191, 123]), /byte order/],
    [Buffer.from([0]), /NUL/],
  ]) {
    writeFileSync(path, data);
    const r = cli([path]);
    assert.equal(r.status, 1);
    assert.match(r.stdout, re);
  }
  rmSync(path);
  symlinkSync(process.cwd() + '/test/fixtures/m001.json', path);
  assert.equal(cli([path]).status, 1);
  rmSync(path);
  writeFileSync(path, '{}');
  assert.throws(
    () =>
      checkAgainstBase({
        text: JSON.stringify(seed),
        itemId: seed.id,
        specs: 'desk/items',
        existing: dir,
      }),
    /base assemblies/,
  );
});
test('authenticated receipt binds extracted bytes through checker and final verdict without repository commands', (t) => {
  const dir = sandbox(t),
    text = JSON.stringify(seed),
    base = dir + '/base';
  mkdirSync(base);
  const gate = {
    kind: 'add',
    item_id: seed.id,
    path: 'assemblies/m001.json',
    file: 'submission.json',
    bytes: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'),
  };
  writeFileSync(dir + '/gate.json', JSON.stringify(gate));
  writeFileSync(dir + '/submission.json', text);
  const args = [
    '--gate',
    dir + '/gate.json',
    '--existing',
    base,
    '--specs',
    'desk/items',
    '--out',
    dir,
  ];
  assert.equal(cli(args).status, 0);
  const final = () =>
    spawnSync(
      process.execPath,
      ['tools/desk-check/final.mjs', '--out', dir, '--stage', 'assembly'],
      { encoding: 'utf8' },
    ).status;
  assert.equal(final(), 0);
  writeFileSync(dir + '/submission.json', text + ' ');
  assert.equal(cli(args).status, 1);
  assert.equal(final(), 1);
});
test('integer fields reject fractional lexemes that round onto the lattice in binary64', () => {
  const text = JSON.stringify(seed).replace(
    /"x":(-?\d+)/,
    (_, x) => '"x":' + x + '.00000000000000000001',
  );
  assert.throws(() => judge(text, seed.id, spec), /integer/);
});
test('a foreign shard cannot supply a verified contact even in place of a real shard', () => {
  const b = loadBoard(spec.board),
    p = structuredClone(seed),
    shard = p.placements[0].shard;
  const foreign = b.shards.find(
    (s) => s.edges.every((e) => !e.border) && s.marks.length === 1,
  ).id;
  p.placements[0].shard = foreign;
  for (const j of p.joins) {
    if (j.a === shard) j.a = foreign;
    if (j.b === shard) j.b = foreign;
  }
  assert.throws(() => run(p), /align|overlap/);
});
test('the complete format example is the accepted studio fixture', () => {
  const doc = readFileSync('docs/FORMAT.md', 'utf8');
  const text = doc.split('```json\n')[1].split('\n```')[0];
  assert.deepEqual(judge(text, 'm001', spec).piece, seed);
});
