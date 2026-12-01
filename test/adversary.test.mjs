import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { distinct, judge, loadSpec } from '../tools/desk-check/assembly.mjs';
import { certifyUniqueMates } from '../tools/desk-check/tray-mates.mjs';
import { overlap, solid } from '../src/geometry.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => JSON.parse(readFileSync(join(root, path), 'utf8'));

function world([u, v], { x, y, angle_mdeg: angle }) {
  switch (angle) {
    case 0: return [x + u, y + v];
    case 90000: return [x - v, y + u];
    case 180000: return [x - u, y - v];
    case 270000: return [x + v, y - u];
  }
  throw new Error('oracle angle');
}

const homogeneous = ([x, y]) => [BigInt(x), BigInt(y), 1n];
const signAt = ([ax, ay], [bx, by], [x, y, w]) =>
  BigInt(bx - ax) * (y - BigInt(ay) * w) - BigInt(by - ay) * (x - BigInt(ax) * w);

function intersect(p, q, from, to) {
  const intersection = p.map((v, i) => from * q[i] - to * v);
  return intersection[2] < 0n ? intersection.map(v => -v) : intersection;
}

function triangleAreaIntersects(a, b) {
  for (const axis of [0, 1]) {
    const left = a.map(p => p[axis]);
    const right = b.map(p => p[axis]);
    if (Math.max(...left) <= Math.min(...right) || Math.max(...right) <= Math.min(...left)) {
      return false;
    }
  }

  // Clip one triangle against the other's three half-planes. Homogeneous
  // integer coordinates keep the line intersections exact at touching edges.
  let polygon = a.map(homogeneous);
  for (const [i, start] of b.entries()) {
    const end = b[(i + 1) % b.length];
    const clipped = [];
    for (const [j, p] of polygon.entries()) {
      const q = polygon[(j + 1) % polygon.length];
      const from = signAt(start, end, p);
      const to = signAt(start, end, q);
      if (from >= 0n) clipped.push(p);
      if ((from < 0n && to > 0n) || (from > 0n && to < 0n)) {
        clipped.push(intersect(p, q, from, to));
      }
    }
    if (clipped.length < 3) return false;
    polygon = clipped;
  }

  const [x, y, w] = polygon[0];
  const rays = polygon.slice(1).map(([u, v, z]) => [u * w - x * z, v * w - y * z]);
  const direction = rays.find(([u, v]) => u !== 0n || v !== 0n);
  return Boolean(direction && rays.some(([u, v]) => u * direction[1] !== v * direction[0]));
}

function need(condition) {
  if (!condition) throw new Error('oracle rejected the record');
}

function fields(value, ...expected) {
  need(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(), expected.sort());
}

const wholeBetween = (v, min, max) => Number.isInteger(v) && min <= v && v <= max;

function oracle(piece, id, spec, board) {
  fields(piece, 'id', 'board', 'title', 'placements', 'joins');
  need(piece.id === id && piece.board === spec.board);
  need(typeof piece.title === 'string');
  const letters = Array.from(piece.title);
  need(letters.length >= 1 && letters.length <= 60);
  need(/\p{L}/u.test(letters[0]) && /[\p{L}\p{M}\p{N}]/u.test(letters.at(-1)));
  need(letters.every(letter => /^[\p{L}\p{M}\p{N} '’-]$/u.test(letter)
    && !/\p{Default_Ignorable_Code_Point}/u.test(letter)));
  need(Array.isArray(piece.placements) && piece.placements.length === spec.min_shards);
  need(Array.isArray(piece.joins) && piece.joins.length <= 320);

  const placed = new Map();
  const faces = [];
  for (const p of piece.placements) {
    fields(p, 'shard', 'x', 'y', 'angle_mdeg');
    const shard = board.shards.find(s => s.id === p.shard);
    need(shard && !placed.has(p.shard));
    need(wholeBetween(p.x, -100000, 100000) && wholeBetween(p.y, -100000, 100000));
    need([0, 90000, 180000, 270000].includes(p.angle_mdeg));
    const center = world(shard.center, p);
    const edges = shard.edges.map(edge => ({ ...edge, points: edge.points.map(v => world(v, p)) }));
    const triangles = edges.flatMap(edge =>
      edge.points.slice(1).map((end, i) => [center, edge.points[i], end]));
    need(!triangles.some(a => faces.some(b => triangleAreaIntersects(a, b))));
    faces.push(...triangles);
    placed.set(p.shard, edges);
  }

  const used = new Set();
  const connected = new Map([...placed.keys()].map(k => [k, k]));
  const seenNeighbours = new Map([...placed.keys()].map(k => [k, new Set()]));
  let loops = 0;
  let micrometres = 0;
  for (const j of piece.joins) {
    fields(j, 'a', 'edge_a', 'b', 'edge_b');
    need(j.a !== j.b && placed.has(j.a) && placed.has(j.b));
    const endpoints = [[j.a, j.edge_a], [j.b, j.edge_b]].map(([shard, index]) => {
      const edges = placed.get(shard);
      need(wholeBetween(index, 0, edges.length - 1));
      const endpoint = shard + ':' + index;
      need(!used.has(endpoint) && !edges[index].border);
      used.add(endpoint);
      return edges[index];
    });
    const [a, b] = endpoints;
    assert.deepEqual(a.points, b.points.toReversed());
    const reversedBand = Array.from(b.band).reverse();
    need(Array.from(a.band).filter((color, i) => color === reversedBand[i]).length >= spec.min_color_match);
    for (const [i, [x, y]] of a.points.slice(1).entries()) {
      micrometres += Math.round(100 * Math.hypot(x - a.points[i][0], y - a.points[i][1]));
    }
    const merged = connected.get(j.b);
    if (merged === connected.get(j.a) && !seenNeighbours.get(j.a).has(j.b)) loops++;
    seenNeighbours.get(j.a).add(j.b);
    seenNeighbours.get(j.b).add(j.a);
    for (const [shard, component] of connected) {
      if (component === merged) connected.set(shard, connected.get(j.a));
    }
  }

  const joins = piece.joins.length;
  need(new Set(connected.values()).size === 1);
  need(joins >= spec.min_joins && loops >= spec.min_cycles);
  need(micrometres >= 1000 * spec.min_seam_mm);
  need(board.surveys[id] === spec.survey && used.has(spec.survey));
  need(!Object.entries(board.surveys).some(([slot, edge]) => slot !== id && used.has(edge)));
  return { joins, loops, micrometres };
}

function outcome(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

function checker(piece, id, spec, board) {
  const { stats } = judge(JSON.stringify(piece), id, spec, board);
  return { joins: stats.joins, loops: stats.cycles, micrometres: Math.round(stats.seam * 1000) };
}

function rng(seed) {
  return max => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 2 ** 32 * max);
  };
}

function square(id, split = false, half = 6) {
  const corners = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const edges = corners.flatMap(([x, y], i) => {
    const [u, v] = corners[(i + 1) % corners.length];
    const steps = split ? 6 : 4;
    const points = Array.from({ length: steps + 1 }, (_, j) =>
      [x + Math.round(j * (u - x) / steps), y + Math.round(j * (v - y) / steps)]);
    return (split ? [points.slice(0, 4), points.slice(3)] : [points])
      .map(segment => ({ points: segment, band: '0123456776543210', border: false }));
  });
  return { id, center: [0, 0], edges };
}

function grid(width = 2, height = 2, split = false, half = 6) {
  const board = { name: 'grid', total: width * height, shards: [], surveys: { m004: split ? 's1:2' : 's1:1' } };
  const piece = { id: 'm004', board: board.name, title: 'Grid study', placements: [], joins: [] };
  const seam = (a, edgeA, b, edgeB) => {
    if (split) {
      seamRecord(a, edgeA * 2, b, edgeB * 2 + 1);
      seamRecord(a, edgeA * 2 + 1, b, edgeB * 2);
    } else {
      seamRecord(a, edgeA, b, edgeB);
    }
  };
  const seamRecord = (a, edge_a, b, edge_b) =>
    piece.joins.push({ a: 's' + a, edge_a, b: 's' + b, edge_b });
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const number = row * width + col + 1;
      const id = 's' + number;
      board.shards.push(square(id, split, half));
      piece.placements.push({ shard: id, x: 2 * half * col, y: 2 * half * row, angle_mdeg: 0 });
      if (col) seam(number - 1, 1, number, 3);
      if (row) seam(number - width, 2, number, 0);
    }
  }
  const spec = {
    board: board.name, min_shards: board.total, max_shards: board.total, min_joins: 4,
    min_cycles: 1, min_seam_mm: 4, min_color_match: 16, survey: board.surveys.m004,
  };
  return { board, piece, spec };
}

function move(piece, angle, x, y) {
  for (const p of piece.placements) {
    [p.x, p.y] = world([p.x, p.y], { x, y, angle_mdeg: angle });
    p.angle_mdeg = (p.angle_mdeg + angle) % 360000;
  }
}

function flip({ a, edge_a, b, edge_b }) {
  return { a: b, edge_a: edge_b, b: a, edge_b: edge_a };
}

// Give each physical contact its own reversible pigment band, so the
// synthetic plates pass the same whole-tray certification as the public trays.
function certifyGrid({ board, piece }) {
  const shards = new Map(board.shards.map(s => [s.id, s]));
  for (const s of board.shards) for (const e of s.edges) e.border = true;
  for (const [i, j] of piece.joins.entries()) {
    const a = shards.get(j.a).edges[j.edge_a], b = shards.get(j.b).edges[j.edge_b];
    const samples = Array.from({ length: 16 }, (_, k) =>
      ((i % 13 + k * (1 + Math.floor(i / 13))) % 13).toString(16));
    a.band = samples.join('');
    b.band = samples.reverse().join('');
    a.border = b.border = false;
  }
  certifyUniqueMates(board);
}

test('segmented contacts certify raw joins and length but only distinct neighbours close circuits', () => {
  const strip = grid(6, 1, true, 30);
  certifyGrid(strip);
  strip.spec.min_joins = 10;
  strip.spec.min_seam_mm = 30;
  strip.spec.min_cycles = 5;
  assert.throws(() => checker(strip.piece, 'm004', strip.spec, strip.board),
    /10 joins and 0 loops; need 10 joins and 5 loops/);

  const panel = grid(3, 2, true, 30);
  certifyGrid(panel);
  const sameFloor = { ...strip.spec, min_cycles: 2 };
  assert.throws(() => checker(strip.piece, 'm004', sameFloor, strip.board),
    /10 joins and 0 loops; need 10 joins and 2 loops/);
  panel.piece.joins = panel.piece.joins.map((j, i) => i % 2 ? flip(j) : j);
  assert.deepEqual(checker(panel.piece, 'm004', sameFloor, panel.board),
    { joins: 14, loops: 2, micrometres: 42000 });
});

function twoSurveys(fixture, seams, firstMark, secondMark) {
  const { board, piece, spec } = fixture;
  certifyGrid(fixture);
  const make = (id, take, skip) => {
    const survey = take.a + ':' + take.edge_a;
    board.surveys[id] = survey;
    const copy = structuredClone({ ...piece, id, joins: seams.filter(j => j !== skip) });
    return { piece: copy, spec: { ...spec, survey } };
  };
  return [make('m004', firstMark, secondMark), make('m005', secondMark, firstMark)];
}

test('identical restored artwork at exactly 2/20 different seams fails in either survey order', t => {
  const fixture = grid(5, 3);
  const seams = fixture.piece.joins.filter(j => !['s6','s7'].includes(j.a) || j.edge_a !== 1);
  assert.equal(seams.length, 20);
  const [a, b] = twoSurveys(fixture, seams, seams[0], seams[1]);
  for (const s of [a, b]) {
    assert.equal(checker(s.piece, s.piece.id, s.spec, fixture.board).joins, 19);
  }
  // Exercise the public CLI against two different base inventories. The
  // checker loads and certifies the tray from disk in each process.
  const dir = mkdtempSync(join(root, '.quality-art-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of ['package.json', 'src/geometry.js', 'tools/desk-check', 'desk/legacy.json'])
    cpSync(join(root, path), join(dir, path), { recursive: true });
  for (const sub of ['boards', 'desk/items', 'assemblies']) mkdirSync(join(dir, sub), { recursive: true });
  const save = (path, data) => writeFileSync(join(dir, path), JSON.stringify(data));
  save('boards/grid.json', fixture.board);
  for (const { piece, spec } of [a, b]) {
    save('desk/items/' + piece.id + '.json', { item_id: piece.id, slot_path: 'assemblies/' + piece.id + '.json',
      spec: { ...spec, tier: 'starter', min_distance_pct: 10, max_components: 1, max_seam_err: 0 } });
  }
  move(b.piece, 90000, 37, -43);
  b.piece.placements.reverse();
  b.piece.joins = b.piece.joins.reverse().map(flip);
  for (const [candidate, prior] of [[a.piece, b.piece], [b.piece, a.piece]]) {
    save(candidate.id + '.json', candidate);
    save('assemblies/' + prior.id + '.json', prior);
    const result = spawnSync(process.execPath, ['tools/desk-check/assembly.mjs', candidate.id + '.json'],
      { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stdout, /0\/\d+ different restored area.*10%/);
    rmSync(join(dir, 'assemblies', prior.id + '.json'));
  }
});

test('visible extensions meet the inclusive area floor by size even when the new shard count is fixed', () => {
  for (const width of [22, 24, 26]) {
    const fixture = grid(5, 4, false, 27);
    const { board, piece } = fixture;
    const extension = new Set(['s5', 's10', 's15', 's20']);
    for (const shard of board.shards.filter(s => extension.has(s.id))) {
      for (const edge of shard.edges) {
        edge.points = edge.points.map(([x, y]) => [Math.round((x + 27) * width / 54) - 27, y]);
      }
      shard.center[0] = width / 2 - 27;
    }
    const [small, large] = twoSurveys(fixture, piece.joins, piece.joins[0],
      piece.joins.find(j => extension.has(j.b)));
    small.piece.placements = small.piece.placements.filter(p => !extension.has(p.shard));
    small.piece.joins = small.piece.joins.filter(j => !extension.has(j.a) && !extension.has(j.b));
    small.spec.min_shards = small.spec.max_shards = 16;
    move(large.piece, 270000, 508, -114);
    for (const s of [small, large]) checker(s.piece, s.piece.id, s.spec, board);
    for (const [a, b] of [[small.piece, large.piece], [large.piece, small.piece]]) {
      const compare = () => distinct(a, b, 10, board);
      if (width < 24) assert.throws(compare, /different restored area/);
      else assert.doesNotThrow(compare);
    }
  }
});

test('area comparison selects the largest matching area across competing motions', () => {
  // Unit-check the comparison independently of seam geometry. One large
  // painted shard outweighs five small ones aligned by a different motion.
  const board = { shards: Array.from({ length: 6 }, (_, i) => square('s' + i, false, i ? 2 : 20)) };
  const prior = {
    id: 'm004', board: 'grid',
    placements: board.shards.map(({ id }, i) => ({
      shard: id, x: i * 70 + 1, y: i * 20 - 7, angle_mdeg: (i % 4) * 90000,
    })),
    joins: [{ a: 's0', edge_a: 1, b: 's1', edge_b: 3 }],
  };
  const candidate = structuredClone(prior);
  candidate.joins = [{ a: 's2', edge_a: 1, b: 's3', edge_b: 3 }];
  const big = candidate.placements.shift();
  move(candidate, 180000, 18, 51);
  const single = { placements: [big] };
  move(single, 270000, -34, 12);
  candidate.placements.push(big);
  // A = B = 1680. Best common area is 1600, giving 160 / 1760.
  for (const [a, b] of [[prior, candidate], [candidate, prior]]) {
    assert.doesNotThrow(() => distinct(a, b, 9, board));
    assert.throws(() => distinct(a, b, 10, board), /320\/3520 different restored area/);
  }
});

test('independent exact-clipping oracle agrees on 600 generated judgements', t => {
  const rand = rng(0x53484152);
  const seen = new Set();
  let accepted = 0;
  for (let i = 0; i < 600; i++) {
    const { board, piece, spec } = grid(2 + rand(2), 2 + rand(2), Boolean(rand(2)));
    move(piece, 90000 * rand(4), rand(199800) - 99900, rand(199800) - 99900);
    piece.title += ' ' + i;
    if (rand(2)) piece.placements.reverse();
    if (rand(2)) piece.joins.reverse();
    piece.joins = piece.joins.map(j => rand(2) ? flip(j) : j);
    const p = piece.placements[rand(piece.placements.length)];
    const j = piece.joins[rand(piece.joins.length)];
    const edge = board.shards.find(shard => shard.id === j.a).edges[j.edge_a];
    switch (i % 15) {
      case 0:
      case 1:
      case 2:
      case 3: break;
      case 4: p.x += rand(7) - 3; break;
      case 5: p.angle_mdeg = (p.angle_mdeg + 90000) % 360000; break;
      case 6: p.x = 100001; break;
      case 7: j.edge_a = -1; break;
      case 8: edge.border = true; break;
      case 9: edge.band = '1111111111111111'; break;
      case 10: board.surveys.m005 = j.a + ':' + j.edge_a; break;
      case 11: spec.min_cycles = piece.joins.length - piece.placements.length + 2; break;
      case 12: spec.min_joins = piece.joins.length + 1; break;
      case 13: piece.joins.push(flip(j)); break;
      case 14: spec.min_seam_mm = 100; break;
    }
    seen.add(JSON.stringify([piece.placements, piece.joins, spec, board.surveys]));
    const expected = outcome(() => oracle(piece, piece.id, spec, board));
    if (expected) accepted++;
    assert.deepEqual(outcome(() => checker(piece, piece.id, spec, board)), expected, 'case ' + i);
  }
  assert.equal(seen.size, 600);
  assert.ok(accepted >= 160 && accepted <= 200, `unexpected coverage: ${accepted} accepted`);
  t.diagnostic(`${accepted} accepted, ${600 - accepted} rejected`);
});

test('independent oracle agrees on all three studio surveys', () => {
  for (const id of ['m001', 'm002', 'm003']) {
    const piece = read('test/fixtures/' + id + '.json');
    const spec = loadSpec(join(root, 'desk/items'), id);
    const board = read('boards/' + piece.board + '.json');
    assert.deepEqual(checker(piece, id, spec, board), oracle(piece, id, spec, board));
  }
});

test('each published fracture has at most one mate at its tray’s lowest pigment floor', () => {
  const items = Array.from({ length: 33 }, (_, i) =>
    read('desk/items/m' + String(i + 1).padStart(3, '0') + '.json'));
  const trayNames = new Set(items.map(item => item.spec.board));
  const angles = [0, 90000, 180000, 270000];
  const signature = points => {
    const [x, y] = points[0];
    return JSON.stringify(points.map(([u, v]) => [u - x, v - y]));
  };
  for (const name of trayNames) {
    const board = read('boards/' + name + '.json');
    const floor = Math.min(...items.filter(item => item.spec.board === name)
      .map(item => item.spec.min_color_match));
    const edges = board.shards.flatMap(shard => shard.edges.flatMap((edge, index) =>
      edge.border ? [] : [{ ...edge, shard: shard.id, index }]));
    const byShape = new Map();
    for (const edge of edges) {
      for (const angle_mdeg of angles) {
        const key = signature(edge.points.map(point => world(point, { x: 0, y: 0, angle_mdeg })));
        if (!byShape.has(key)) byShape.set(key, new Set());
        byShape.get(key).add(edge);
      }
    }
    for (const edge of edges) {
      const candidates = byShape.get(signature(edge.points.toReversed())) ?? [];
      const mates = Array.from(candidates).filter(other => other.shard !== edge.shard &&
        Array.from(edge.band).filter((color, i) => color === other.band[15 - i]).length >= floor);
      assert.ok(mates.length <= 1, `${name} ${edge.shard}:${edge.index} matched ${mates.length} mates`);
    }
  }
});

test('format boundaries for whole-survey judgement', () => {
  const cases = [
    ['one-letter title', true, ({ piece }) => { piece.title = 'A'; }],
    ['sixty astral letters', true, ({ piece }) => { piece.title = '𐐀'.repeat(60); }],
    ['sixty-one code points', false, ({ piece }) => { piece.title = '𐐀'.repeat(61); }],
    ['empty title', false, ({ piece }) => { piece.title = ''; }],
    ['mark, curly apostrophe and number', true, ({ piece }) => { piece.title = 'A’b-c 2\u0301'; }],
    ['starts with mark', false, ({ piece }) => { piece.title = '\u0301A'; }],
    ['starts with number', false, ({ piece }) => { piece.title = '1A'; }],
    ['terminal apostrophe', false, ({ piece }) => { piece.title = "A'"; }],
    ['terminal hyphen', false, ({ piece }) => { piece.title = 'A-'; }],
    ['terminal space', false, ({ piece }) => { piece.title = 'A '; }],
    ['terminal line break', false, ({ piece }) => { piece.title = 'A\n'; }],
    ['default-ignorable letter', false, ({ piece }) => { piece.title = 'A\u115F'; }],
    ['default-ignorable mark', false, ({ piece }) => { piece.title = 'A\u034F'; }],
    ['tab', false, ({ piece }) => { piece.title = 'A\tB'; }],
    ['nonbreaking space', false, ({ piece }) => { piece.title = 'A\u00A0B'; }],
    ['wrong board', false, ({ piece }) => { piece.board = 'wrong'; }],
    ['wrong slot', false, ({ piece }) => { piece.id = 'm005'; }],
    ['missing field', false, ({ piece }) => { delete piece.joins[0].edge_a; }],
    ['extra field', false, ({ piece }) => { piece.placements[0].extra = 0; }],
    ['same shard twice', false, ({ piece }) => { piece.placements[1].shard = 's1'; }],
    ['too few shards', false, ({ piece }) => { piece.placements.pop(); }],
    ['too many shards', false, ({ piece }) => { piece.placements.push(piece.placements[0]); }],
    ['unknown shard', false, ({ piece }) => { piece.placements[0].shard = 's0'; }],
    ['coordinate corners', true, ({ piece }) => move(piece, 0, -100000, 99988)],
    ['opposite coordinate corners', true, ({ piece }) => move(piece, 0, 99988, -100000)],
    ['below coordinate bounds', false, ({ piece }) => move(piece, 0, -100001, 0)],
    ['above coordinate bounds', false, ({ piece }) => move(piece, 0, 0, 99989)],
    ['negative quarter-turn', false, ({ piece }) => { piece.placements[0].angle_mdeg = -90000; }],
    ['below quarter-turn', false, ({ piece }) => { piece.placements[0].angle_mdeg = 89999; }],
    ['full turn', false, ({ piece }) => { piece.placements[0].angle_mdeg = 360000; }],
    ['edge just outside its shard', false, ({ piece }) => { piece.joins[0].edge_a = 4; }],
    ['join to itself', false, ({ piece }) => { piece.joins[0].b = piece.joins[0].a; }],
    ['join to unplaced shard', false, ({ piece }) => { piece.joins[0].b = 's0'; }],
    ['same seam reversed', false, ({ piece }) => { piece.joins.push(flip(piece.joins[0])); }],
    ['internal vertex shifted', false, ({ board }) => { board.shards[0].edges[1].points[2][1]++; }],
    ['mate shortened', false, ({ board }) => { board.shards[0].edges[1].points.splice(1, 1); }],
    ['colour exactly at minimum', true, ({ board, spec }) => {
      spec.min_color_match = 12;
      board.shards[0].edges[1].band = 'ffff456776543210';
    }],
    ['colour below minimum', false, ({ board, spec }) => {
      spec.min_color_match = 12;
      board.shards[0].edges[1].band = 'fffff56776543210';
    }],
    ['missing assigned edge', false, ({ board, spec }) => { board.surveys.m004 = spec.survey = 's1:0'; }],
    ['unassigned mark recorded', false, ({ board }) => { board.surveys.m005 = 's2:3'; }],
    ['one verified join below floor', false, ({ piece, spec }) => {
      piece.joins.pop();
      spec.min_cycles = 0;
      spec.min_seam_mm = 3;
    }],
    ['connected tree with zero loops', false, ({ piece, spec }) => {
      piece.joins.pop();
      spec.min_joins = 3;
      spec.min_seam_mm = 3;
    }],
    ['outside seam length floor', false, ({ spec }) => { spec.min_seam_mm = 5; }],
    ['isolated shard with permissive floors', false, ({ piece, spec }) => {
      piece.joins = piece.joins.filter(j => j.b !== 's4');
      spec.min_joins = spec.min_cycles = spec.min_seam_mm = 0;
    }],
    ['coincident polygons', false, ({ piece }) => { piece.placements[1].x = 0; }],
    ['one-unit interior overlap', false, ({ piece }) => { piece.placements[1].x--; }],
  ];
  for (const [label, valid, edit] of cases) {
    const fixture = grid();
    edit(fixture);
    const { piece, spec, board } = fixture;
    assert.equal(Boolean(outcome(() => oracle(piece, 'm004', spec, board))), valid, label + ' (oracle)');
    assert.equal(Boolean(outcome(() => checker(piece, 'm004', spec, board))), valid, label + ' (checker)');
  }
});

test('the 160-shard limit and exactly 320 separate seams can certify a connected survey', () => {
  const { piece, spec, board } = grid(16, 10, true);
  const all = piece.joins;
  // First keep the left joins and leftmost vertical joins, a spanning tree.
  const tree = all.filter(j => j.edge_a < 4 || (Number(j.a.slice(1)) - 1) % 16 === 0)
    .filter((_, i) => i % 2 === 0);
  piece.joins = [...tree, ...all.filter(j => !tree.includes(j))].slice(0, 320);
  assert.equal(piece.placements.length, 160);
  assert.equal(piece.joins.length, 320);
  assert.deepEqual(checker(piece, 'm004', spec, board), oracle(piece, 'm004', spec, board));
  piece.joins.push(all.find(j => !piece.joins.includes(j)));
  assert.throws(() => checker(piece, 'm004', spec, board), /at most 320 joins/);
});

test('seam length exactly at an integer millimetre floor is accepted', () => {
  const { board, piece, spec } = grid(2, 2, false, 5);
  assert.equal(checker(piece, 'm004', spec, board).micrometres, 4000);
  assert.equal(oracle(piece, 'm004', spec, board).micrometres, 4000);
  const shorter = grid(2, 2, false, 4);
  assert.throws(() => checker(shorter.piece, 'm004', shorter.spec, shorter.board), /mm verified/);
});

test('the maximum 88 triangular faces per shard preserve exact boundary contact', () => {
  const { board, piece, spec } = grid(2, 2, true);
  for (const shard of board.shards) {
    for (const edge of shard.edges) {
      const [x, y] = edge.points[0];
      const [u, v] = edge.points.at(-1);
      edge.points = Array.from({ length: 12 }, (_, i) => [(11 - i) * x + i * u, (11 - i) * y + i * v]);
    }
  }
  for (const placement of piece.placements) {
    placement.x *= 11;
    placement.y *= 11;
  }
  assert.equal(checker(piece, 'm004', spec, board).micrometres, 52800);
  assert.deepEqual(checker(piece, 'm004', spec, board), oracle(piece, 'm004', spec, board));
});

test('exact clipping distinguishes partial boundary and point contact from containment', () => {
  const a = square('s1');
  const p = { x: 0, y: 0, angle_mdeg: 0 };
  const triangles = (shard, pose) => {
    const center = world(shard.center, pose);
    return shard.edges.flatMap(e => e.points.slice(1)
      .map((point, i) => [center, world(e.points[i], pose), world(point, pose)]));
  };
  for (const [x, y, half, expected] of [
    [12, 7, 6, false],
    [12, 12, 6, false],
    [11, 11, 6, true],
    [0, 0, 4, true],
  ]) {
    const b = square('s2', false, half);
    const q = { x, y, angle_mdeg: 270000 };
    const left = triangles(a, p);
    const right = triangles(b, q);
    assert.equal(left.some(u => right.some(v => triangleAreaIntersects(u, v))), expected);
    assert.equal(overlap(solid(a, p), solid(b, q)), expected);
  }
});

test('a base item cannot configure a range in place of its exact shard count', () => {
  const dir = mkdtempSync(join(root, '.adversary-spec-'));
  try {
    const item = read('desk/items/m004.json');
    const path = join(dir, 'm004.json');
    writeFileSync(path, JSON.stringify(item));
    assert.equal(loadSpec(dir, 'm004').min_shards, item.spec.min_shards);
    item.spec.max_shards++;
    writeFileSync(path, JSON.stringify(item));
    assert.throws(() => loadSpec(dir, 'm004'), {
      message: 'base item m004 must set min_shards and max_shards to the same count (got 9 and 10)',
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the contributor CLI rejects the studio file and accepts the same survey in an open-slot fixture', t => {
  const run = (cwd, checker) => {
    const child = spawnSync(process.execPath, [checker, 'assemblies/m001.json'], {
      cwd, encoding: 'utf8', timeout: 6000,
    });
    assert.ifError(child.error);
    assert.equal(child.stderr, '');
    return child;
  };
  const local = 'tools/desk-check/local.mjs';
  const reserved = run(root, local);
  assert.equal(reserved.status, 1);
  assert.equal(reserved.stdout.trim(), 'REJECTED: creator seed slot m001 is reserved');
  const offline = run(root, 'tools/desk-check/assembly.mjs');
  assert.equal(offline.status, 0);
  assert.match(offline.stdout, /^ACCEPTED: m001 /);

  const fixture = mkdtempSync(join(root, '.adversary-local-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  for (const path of ['package.json', 'assemblies', 'boards', 'desk', 'tools/desk-check', 'src/geometry.js'])
    cpSync(join(root, path), join(fixture, path), { recursive: true });
  const kit = read('desk/kit.json');
  kit.seedIds = kit.seedIds.filter(id => id !== 'm001');
  writeFileSync(join(fixture, 'desk/kit.json'), JSON.stringify(kit));
  const open = run(fixture, local);
  assert.equal(open.status, 0, open.stdout);
  assert.match(open.stdout, /^ACCEPTED: m001 /m);
});

test('a malformed placement collection gets a schema rejection', () => {
  const { board, piece, spec } = grid();
  assert.ok(checker(piece, 'm004', spec, board));
  piece.placements = { length: { toString: null, valueOf: null } };
  assert.throws(() => checker(piece, 'm004', spec, board), { message: 'placements must be an array' });
});

function evidence(indices, id = 'm004') {
  const joins = indices.map(i => ({ a: 'a' + i, edge_a: 0, b: 'b' + i, edge_b: 1 }));
  const placements = joins.flatMap((j, i) => [
    { shard: j.a, x: 12 * i, y: 0, angle_mdeg: 0 },
    { shard: j.b, x: 12 * i, y: -12, angle_mdeg: 0 },
  ]);
  return { id, board: 'grid', joins, placements };
}

function independentDistance(left, right, percent) {
  if (left.board !== right.board) return true;
  const found = (arr, j) => arr.some(k =>
    (j.a === k.a && j.b === k.b && j.edge_a === k.edge_a && j.edge_b === k.edge_b) ||
    (j.a === k.b && j.b === k.a && j.edge_a === k.edge_b && j.edge_b === k.edge_a));
  const leftOnly = left.joins.filter(j => !found(right.joins, j)).length;
  const rightOnly = right.joins.filter(j => !found(left.joins, j)).length;
  return Boolean(leftOnly && rightOnly &&
    (leftOnly + rightOnly) / (left.joins.length + rightOnly) >= percent / 100);
}

test('seam evidence is bidirectional and enforces a 10% inclusive threshold', () => {
  const range = n => Array.from({ length: n }, (_, i) => i);
  const board = { shards: range(22).flatMap(i => [square('a' + i), square('b' + i)]) };
  const known = evidence(range(19));
  const atThreshold = evidence([...range(18), 19], 'm005');
  const cases = [
    [known, atThreshold, true],
    [evidence(range(20)), evidence([...range(19), 20]), false],
    [evidence(range(18)), evidence([...range(17), 18]), true],
    [known, evidence(range(1)), false],
    [known, evidence(range(22)), false],
    [known, { ...known, id: 'm033', title: 'Disguised copy', joins: known.joins.toReversed().map(flip) }, false],
    [known, { ...known, board: 'another' }, true],
  ];
  for (const [left, right, expected] of cases) {
    for (const [a, b] of [[left, right], [right, left]]) {
      assert.equal(independentDistance(a, b, 10), expected);
      assert.equal(outcome(() => { distinct(a, b, 10, board); return true; }) === true, expected);
    }
  }
});

test('CLI rejects malformed bytes and accepts exact byte limits', () => {
  const dir = mkdtempSync(join(root, '.adversary-bytes-'));
  const path = join(dir, 'm001.json');
  const seed = read('test/fixtures/m001.json');
  const source = JSON.stringify(seed);
  try {
    const probes = [
      ['empty file', '', false],
      ['actual seed under offline calibration', source, true],
      ['at limit', source.padEnd(32768), true],
      ['one byte too many', source.padEnd(32769), false],
      ['large file', source.padEnd(2 ** 21), false],
      ['1 GiB sparse file', source, false],
      ['deeply nested', '['.repeat(16000) + '0' + ']'.repeat(16000), false],
      ['trailing value', source + ' true', false],
      ['single UTF-8 BOM', '\uFEFF' + source, false],
      ['raw NUL', source + '\0', false],
      ['bad UTF-8', Buffer.concat([Buffer.from(source), Buffer.from([0xc0, 0x80])]), false],
      ['truncated UTF-8', Buffer.concat([Buffer.from(source), Buffer.from([0xe2, 0x80])]), false],
      ['lone UTF-8 surrogate', Buffer.concat([Buffer.from(source), Buffer.from([0xed, 0xa0, 0x80])]), false],
      ['duplicate key', source.replace('{"id"', '{"id":"m001","id"'), false],
      ['escaped duplicate key', source.replace('{"id"', '{"i\\u0064":"m001","id"'), false],
      ['forbidden key', source.replace('{"id"', '{"\\u005f_proto__":{},"id"'), false],
      ['trailing comma', source.slice(0, -1) + ',}', false],
      ['leading zero', source.replace('"angle_mdeg":0', '"angle_mdeg":00'), false],
      ['negative zero integer', source.replace('"angle_mdeg":0', '"angle_mdeg":-0'), true],
      ['decimal', source.replace(/"x":(-?\d+)/, '"x":$1.0'), false],
      ['exponent', source.replace(/"x":(-?\d+)/, '"x":$1e0'), false],
      ['integer too large for Number', source.replace(/"x":-?\d+/, '"x":9007199254740993'), false],
      ['maximum bytes including multibyte letters',
        source.replace(seed.title, '𐐀'.repeat(60)) + ' '.repeat(32768 -
          Buffer.byteLength(source.replace(seed.title, '𐐀'.repeat(60)))), true],
    ];
    for (const [label, bytes, accepted] of probes) {
      writeFileSync(path, bytes);
      if (label === '1 GiB sparse file') truncateSync(path, 2 ** 30);
      const child = spawnSync(process.execPath, [
        'tools/desk-check/assembly.mjs', path, '--existing', dir,
      ], { cwd: root, encoding: 'utf8', timeout: 20000 });
      assert.ifError(child.error);
      assert.equal(child.signal, null, label);
      assert.equal(child.status, accepted ? 0 : 1, label + ': ' + child.stdout);
      assert.match(child.stdout, accepted ? /^ACCEPTED:/ : /^REJECTED:/, label);
      assert.equal(child.stderr, '', label);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
