import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';

// An independent half-plane clip computes intersection area for each triangle pair.
function intersection(subject, clip) {
  const side = ([x, y], [u, v], [a, b]) =>
    (u - x) * (b - y) - (v - y) * (a - x);
  for (let k = 0; k < 3; k++) {
    const points = [];
    for (let i = 0; i < subject.length; i++) {
      const p = subject[i],
        q = subject[(i + 1) % subject.length];
      const a = side(clip[k], clip[(k + 1) % 3], p),
        b = side(clip[k], clip[(k + 1) % 3], q);
      if (a >= 0) points.push(p);
      if (a * b < 0)
        points.push(p.map((v, j) => v + ((q[j] - v) * a) / (a - b)));
    }
    subject = points;
  }
  return (
    Math.abs(
      subject.reduce((sum, [x, y], i) => {
        const [u, v] = subject[(i + 1) % subject.length];
        return sum + x * v - y * u;
      }, 0),
    ) > 1e-7
  );
}

test('exact positive-area collision agrees with independent clipped areas on 720 placements', async () => {
  assert.ok(
    existsSync('src/geometry.js'),
    'the plate geometry kernel is present',
  );
  const { trianglesOverlap } = await import('../src/geometry.js');
  for (let i = 0; i < 720; i++) {
    const x = (i % 13) - 6,
      y = (Math.floor(i / 13) % 13) - 6;
    const a = [
        [0, 0],
        [8, 1],
        [2, 7],
      ],
      b = [
        [x, y],
        [x + 3 + (i % 7), y + 1],
        [x + 1, y + 2 + (i % 4)],
      ];
    assert.equal(trianglesOverlap(a, b), intersection(a, b), 'case ' + i);
  }
});

test('every specified tray has its own public geometry', () => {
  const names = [
    'compass-mosaic',
    'ceramic-tile',
    'botanical-plate',
    'sundial-stone',
    'harbor-chart',
    'star-planisphere',
    'architectural-plan',
    'textile-sampler',
    'fresco-medallion',
    'grand-cartouche',
  ];
  for (const name of names)
    assert.ok(existsSync('boards/' + name + '.json'), name);
});

import { seamCheck, solid, overlap } from '../src/geometry.js';
const ORIGIN = { x: 0, y: 0, angle_mdeg: 0 };
test('480 seam decisions agree with a second arc sampler, band count and independent rigid transform', () => {
  const move = (p, t) => {
    const a = (t.angle_mdeg * Math.PI) / 180000;
    return [
      Math.round(p[0] * Math.cos(a) - p[1] * Math.sin(a)) + t.x,
      Math.round(p[0] * Math.sin(a) + p[1] * Math.cos(a)) + t.y,
    ];
  };
  function sample(path) {
    const lengths = path
      .slice(1)
      .map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    return Array.from({ length: 16 }, (_, i) => {
      let d = (total * i) / 15,
        k = 0;
      while (k < lengths.length - 1 && d > lengths[k]) d -= lengths[k++];
      return path[k].map((v, j) => v + ((path[k + 1][j] - v) * d) / lengths[k]);
    });
  }
  for (let i = 0; i < 480; i++) {
    const pose = {
      x: (i % 29) - 16,
      y: (i % 17) - 8,
      angle_mdeg: (i % 4) * 90000,
    };
    const f = {
      points: [
        [0, 0],
        [2, 1 + (i % 4)],
        [5, 1 - (i % 5)],
        [9, 0],
      ],
      band: '0123456789abcdef',
    };
    const reverse = f.points.map((p) => move(p, pose)).reverse(),
      band = [...f.band].reverse();
    if (i % 3 === 2) reverse[1][0] += 1;
    if (i % 7 === 1) band[4] = '0';
    const g = { points: reverse, band: band.join(''), border: i % 19 === 1 };
    const u = sample(f.points.map((p) => move(p, pose))),
      v = sample([...reverse].reverse());
    const valid =
      !g.border &&
      u.every((p, k) => Math.hypot(p[0] - v[k][0], p[1] - v[k][1]) < 1e-7);
    if (valid) {
      const result = seamCheck(f, g, pose, ORIGIN);
      assert.equal(result.match, i % 7 === 1 ? 15 : 16);
    } else assert.throws(() => seamCheck(f, g, pose, ORIGIN));
  }
});
test('fine-grid interior occupancy independently checks 441 concave-shard translations', () => {
  const outline = [
      [0, 0],
      [6, 0],
      [6, 3],
      [4, 3],
      [4, 5],
      [0, 5],
    ],
    center = [2, 2];
  const shard = {
    center,
    edges: outline.map((p, i) => ({
      points: [p, outline[(i + 1) % outline.length]],
    })),
  };
  function raster(x, y) {
    const cells = new Set();
    for (let j = 0; j < 20; j++)
      for (let i = 0; i < 24; i++) {
        if (i >= 16 && j >= 12) continue;
        cells.add(i + x * 4 + ',' + (j + y * 4));
      }
    return cells;
  }
  const cells = raster(0, 0),
    base = solid(shard, ORIGIN);
  for (let x = -10; x <= 10; x++)
    for (let y = -10; y <= 10; y++)
      assert.equal(
        overlap(base, solid(shard, { ...ORIGIN, x, y })),
        [...raster(x, y)].some((key) => cells.has(key)),
      );
});
test('integer seam lengths match independently rounded Euclidean segments in 400 sizes', () => {
  for (let i = 1; i <= 400; i++) {
    const pts = [
        [0, 0],
        [50, -i],
        [i, 222],
        [380, i % 19],
      ],
      edge = { points: pts, band: '123456789abcdef0' };
    const result = seamCheck(
      edge,
      { points: pts.toReversed(), band: '0fedcba987654321' },
      ORIGIN,
      ORIGIN,
    );
    assert.equal(
      result.length,
      pts
        .slice(1)
        .reduce(
          (s, [x, y], j) =>
            s +
            Math.round(
              Math.sqrt((x - pts[j][0]) ** 2 + (y - pts[j][1]) ** 2) * 100,
            ),
          0,
        ),
    );
  }
});
