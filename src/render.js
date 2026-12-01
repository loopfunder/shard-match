import { transform, bounds } from './geometry.js';
export const palettes = [
  ['#e6bd83', '#d4a669', '#ebc994', '#ddaf75', '#e2b777', '#2d4541', '#925132'],
  ['#e1e1ce', '#d7d9c7', '#e9e5cd', '#c8d3c6', '#dce1cb', '#26475e', '#587887'],
  ['#c8c595', '#c2bd8d', '#d5cc9c', '#cdc39b', '#d8d0a4', '#274a39', '#45684a'],
  ['#d2b893', '#c9aa87', '#ddc79d', '#c9b48c', '#dfc49b', '#533f32', '#985c3c'],
  ['#a4c6c5', '#8fb6b9', '#a9c9c4', '#99bdbd', '#b6cec6', '#214c5a', '#59848a'],
];
export const palette = (b) =>
  palettes[b.serial <= 5 ? b.serial - 1 : (b.serial + 2) % 5];
export const outline = (s) => s.edges.flatMap((e) => e.points.slice(0, -1));
export function frame(board, piece) {
  const parts = new Map(board.shards.map((s) => [s.id, s]));
  const all = piece.placements.flatMap((p) =>
    outline(parts.get(p.shard)).map((v) => transform(v, p)),
  );
  const [l, t, r, b] = bounds(all);
  const scale = Math.min(580 / (r - l), 345 / (b - t));
  return {
    scale,
    x: 350 - ((r + l) * scale) / 2,
    y: 212 - ((b + t) * scale) / 2,
  };
}
export function geometry(board, piece) {
  const parts = new Map(board.shards.map((s) => [s.id, s])),
    f = frame(board, piece);
  return piece.placements.map((p) => ({
    s: parts.get(p.shard),
    p,
    scale: f.scale,
    x: f.x + p.x * f.scale,
    y: f.y + p.y * f.scale,
  }));
}
export function shardSvg(s, colors) {
  const path =
    'M' +
    outline(s)
      .map((p) => p.join(' '))
      .join('L') +
    'Z';
  const byPen = new Map();
  for (const [ink, width, ...coords] of s.marks) {
    const key = ink + ':' + width;
    byPen.set(key, (byPen.get(key) ?? '') + 'M' + coords.join(' '));
  }
  const marks = [...byPen]
    .map(([key, d]) => {
      const [ink, w] = key.split(':').map(Number);
      return `<path d="${d}" fill="none" stroke="${colors[5 + ink]}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join('');
  // Fine inclusions in the fired surface stay attached to the local triangle fan.
  const boundary = outline(s),
    flecks = [];
  for (let i = 0; i < 28; i++) {
    const corner = (i * 11 + s.tone) % boundary.length;
    const a = boundary[corner],
      b = boundary[(corner + 1) % boundary.length];
    const t = ((i * 37 + 13) % 89) / 91,
      u = ((i * 53 + 23) % 97) / 99;
    const [x, y] = s.center.map((v, j) =>
      Math.round(v + (a[j] - v) * t * (1 - u) + (b[j] - v) * t * u),
    );
    flecks.push('M' + x + ' ' + y + 'l' + (2 + (i % 6)) + ' ' + ((i % 3) - 1));
  }
  const grain =
    '<path d="' +
    flecks.join('') +
    '" stroke="#fff2d8" opacity=".52" stroke-width="2" fill="none"/>';
  return `<path d="${path}" fill="${colors[s.tone]}" stroke="#293632" stroke-width="3"/>${grain}${marks}<path d="${path}" fill="none" stroke="#ffedd0" stroke-opacity=".45" stroke-width="2"/>`;
}
// Outline of every placed shard and all its linework are expressed in its local frame.
export function pose(part, spread, index) {
  const { x, y, s, p, scale } = part,
    [cx, cy] = transform(s.center, p);
  const center = transform([0, 0], p),
    dx = (cx - center[0]) * scale,
    dy = (cy - center[1]) * scale;
  const a = p.angle_mdeg / 1000,
    sign = index % 2 ? 1 : -1;
  const sx = (x + dx - 350) * 0.44 + sign * (10 + (index % 4) * 4);
  const sy = (y + dy - 212) * 0.4 + Math.sin(index * 3) * 20;
  return `translate(${x + dx + sx * spread} ${y + dy + sy * spread}) rotate(${a + sign * (18 + ((index * 19) % 65)) * spread}) scale(${scale}) translate(${-s.center[0]} ${-s.center[1]})`;
}
export function unmatchedEdges(board) {
  // Translation/quarter-turn invariant reversed fracture shape, including the band.
  function signature(points, band) {
    const vectors = points
      .slice(1)
      .map((p, i) => [p[0] - points[i][0], p[1] - points[i][1]]);
    const turns = [vectors];
    for (let i = 1; i < 4; i++)
      turns.push(turns[i - 1].map(([x, y]) => [-y, x]));
    return turns.map((v) => JSON.stringify(v)).sort()[0] + band;
  }
  const lookup = new Map();
  for (const s of board.shards)
    for (const e of s.edges)
      if (!e.border) {
        const key = signature(e.points, e.band);
        if (!lookup.has(key)) lookup.set(key, []);
        lookup.get(key).push(s.id);
      }
  const absent = new Set();
  for (const s of board.shards)
    for (const [i, e] of s.edges.entries()) {
      const mates =
        lookup.get(
          signature([...e.points].reverse(), [...e.band].reverse().join('')),
        ) ?? [];
      if (!e.border && !mates.some((id) => id !== s.id))
        absent.add(s.id + ':' + i);
    }
  return absent;
}
export function trayDecoys(board) {
  const absent = unmatchedEdges(board);
  return board.shards.filter((s) =>
    s.edges.every((e, i) => e.border || absent.has(s.id + ':' + i)),
  );
}
export function inkSwatches(board) {
  const colors = palette(board);
  function blend(a, b, t) {
    const rgb = [1, 3, 5].map((i) =>
      Math.round(
        parseInt(a.slice(i, i + 2), 16) * (1 - t) +
          parseInt(b.slice(i, i + 2), 16) * t,
      ),
    );
    return 'rgb(' + rgb.join(',') + ')';
  }
  return [
    ...Array.from({ length: 12 }, (_, i) =>
      blend(colors[0], colors[5], 0.03 + i * 0.045),
    ),
    colors[5],
    blend(colors[5], colors[0], 0.15),
    colors[6],
    blend(colors[6], colors[0], 0.22),
  ];
}
