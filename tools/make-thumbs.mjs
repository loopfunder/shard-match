// Small indexed-colour PNG drawings wrapped in self-contained SVG. All marks
// are rasterized from the actual local vectors; there is no browser dependency.
import { deflateSync } from 'node:zlib';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import { geometry, outline, palette } from '../src/render.js';
import { transform } from '../src/geometry.js';
import { loadBoard } from './desk-check/assembly.mjs';
const root = new URL('../', import.meta.url);
function chunk(type, data) {
  const tag = Buffer.from(type),
    buf = Buffer.concat([tag, data]);
  let crc = -1;
  for (const byte of buf) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4),
    end = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  end.writeUInt32BE((crc ^ -1) >>> 0);
  return Buffer.concat([header, buf, end]);
}
function png(pixels, colors, W, H) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(W);
  header.writeUInt32BE(H, 4);
  header[8] = 8;
  header[9] = 3;
  const raw = Buffer.alloc((W + 1) * H);
  for (let y = 0; y < H; y++)
    pixels.copy(raw, y * (W + 1) + 1, y * W, (y + 1) * W);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('PLTE', Buffer.from(colors.join('').replaceAll('#', ''), 'hex')),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]).toString('base64');
}
function paint(board, parts, scale) {
  const W = 256 * scale,
    H = 156 * scale;
  const pixels = Buffer.alloc(W * H);
  const put = (x, y, c) => {
    if (x >= 0 && x < W && y >= 0 && y < H) pixels[y * W + x] = c;
  };
  for (let y = 8; y < H; y += 16) for (let x = 8; x < W; x += 16) put(x, y, 1);
  function line(a, b, c, width) {
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) * 1.4) || 1;
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n),
        y = Math.round(a[1] + ((b[1] - a[1]) * i) / n);
      put(x, y, c);
      if (width > 1.5) put(x + 1, y, c);
    }
  }
  for (const part of parts) {
    const { s } = part,
      factor = part.factor * scale,
      point = (v) => part.point(v).map((n) => n * scale);
    const poly = outline(s).map(point),
      ys = poly.map((p) => p[1]);
    for (
      let y = Math.max(0, Math.floor(Math.min(...ys)));
      y <= Math.min(H - 1, Math.ceil(Math.max(...ys)));
      y++
    ) {
      const xs = [];
      for (const [i, a] of poly.entries()) {
        const b = poly[(i + 1) % poly.length];
        if (a[1] > y === b[1] > y) continue;
        xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i < xs.length; i += 2)
        for (let x = Math.ceil(xs[i]); x < xs[i + 1]; x++)
          put(x, y, 2 + s.tone);
    }
    for (const [ink, w, ...coords] of s.marks) {
      for (let i = 2; i < coords.length; i += 2)
        line(
          point(coords.slice(i - 2, i)),
          point(coords.slice(i, i + 2)),
          7 + ink,
          w * factor,
        );
    }
    poly.forEach((p, i) => line(p, poly[(i + 1) % poly.length], 1, 1));
  }
  return png(pixels, ['#22302d', '#374943', ...palette(board)], W, H);
}
export function makeThumbs(index, destination = root) {
  const current = new Set();
  mkdirSync(new URL('thumbs/', destination), { recursive: true });
  function write(name, board, parts, label, overlay = '') {
    const render = (scale) =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 156" role="img"><title>${name} — ${board.title}</title><image width="256" height="156" href="data:image/png;base64,${paint(board, parts, scale)}"/>${overlay}${label ? '<rect y="134" width="256" height="22" fill="#22302d"/><text x="9" y="149" font-family="monospace" fill="#eee6ce" font-size="12">' + label + '</text>' : ''}</svg>\n`;
    let svg = render(2);
    if (Buffer.byteLength(svg) >= 20000) svg = render(1);
    if (Buffer.byteLength(svg) >= 20000)
      throw Error(name + ' thumbnail exceeds 20 KB');
    writeFileSync(new URL('thumbs/' + name + '.svg', destination), svg);
    current.add(name + '.svg');
  }
  for (const p of index.pieces) {
    const b = loadBoard(p.board);
    write(
      p.id,
      b,
      geometry(b, p).map(({ s, p: t, x, y, scale }) => ({
        s,
        factor: scale * 0.36,
        point: (v) => {
          const [u, w] = transform(v, { ...t, x: 0, y: 0 });
          return [(x + u * scale) * 0.36, (y + w * scale) * 0.36];
        },
      })),
      '',
    );
  }
  for (const item of [...index.slots, ...(index.briefs ?? [])]) {
    const b = loadBoard(item.spec.board),
      id = item.item_id,
      level = ['starter', 'standard', 'showcase'].indexOf(item.detail.tier);
    const exemplar = b.shards.find(
      (s) => s.id === item.spec.survey.split(':')[0],
    );
    const profile = b.profiles[id],
      cell = Math.min(133 / profile[0].length, 94 / profile.length);
    const silhouettes = profile
      .flatMap((row, y) =>
        [...row].map((v, x) => {
          const left = 13 + x * cell,
            top = 63 + (y - profile.length / 2) * cell;
          return `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${(cell - 0.7).toFixed(1)}" height="${(cell - 0.7).toFixed(1)}" fill="${v === '1' ? ['#91aa91', '#c7c39e', '#d8b17c'][level] : '#364840'}"/>`;
        }),
      )
      .join('');
    const span = Math.max(
      ...outline(exemplar).flatMap((p) =>
        p.map((v, j) => Math.abs(v - exemplar.center[j])),
      ),
    );
    const factor = 38 / span;
    write(
      'slot-' + id,
      b,
      [
        {
          s: exemplar,
          factor,
          point: (p) => [
            199 + (p[0] - exemplar.center[0]) * factor,
            62 + (p[1] - exemplar.center[1]) * factor,
          ],
        },
      ],
      id.toUpperCase() +
        ' / ' +
        item.detail.tier.toUpperCase() +
        ' / ' +
        item.spec.min_shards +
        ' SHARDS',
      silhouettes +
        '<text x="13" y="123" font-family="monospace" font-size="9" fill="#c6ceba">COVERAGE STUDY</text><text x="163" y="123" font-family="monospace" font-size="9" fill="#c6ceba">SURVEY ' +
        item.spec.survey.toUpperCase() +
        '</text>',
    );
  }
  for (const name of readdirSync(new URL('thumbs/', destination))) {
    if (/^(slot-)?m[0-9]{3}\.svg$/.test(name) && !current.has(name))
      unlinkSync(new URL('thumbs/' + name, destination));
  }
}
if (import.meta.main)
  makeThumbs(JSON.parse(readFileSync(new URL('assemblies/index.json', root))));
