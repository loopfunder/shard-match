import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  decodeUtf8,
  finish,
  readBoundedFile,
  readBaseJson,
} from './lib/common.mjs';
import { parseStrictJson } from './lib/strict-json.mjs';
import { certifyUniqueMates, MIN_TRAY_PIGMENT_MATCH } from './tray-mates.mjs';
import { solid, overlap, rotate, seamCheck } from '../../src/geometry.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const MAX_BYTES = 32768;
const validId = (id) =>
  typeof id === 'string' &&
  /^m(?:00[1-9]|0[12][0-9]|03[0-3])(?![\s\S])/.test(id);
const fail = (message) => {
  throw Error(message);
};
const integer = (v, low, high) =>
  Number.isSafeInteger(v) && v >= low && v <= high;
function fields(obj, keys, label) {
  if (
    !obj ||
    Array.isArray(obj) ||
    typeof obj !== 'object' ||
    Object.keys(obj).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(obj, k))
  )
    fail(label + ' requires exactly ' + keys.join(', '));
}
const readBytes = (path) =>
  readBoundedFile(path, MAX_BYTES, { nonExecutable: true });
function decode(bytes) {
  const { text, reason } = decodeUtf8(bytes);
  if (reason) fail(reason);
  return text;
}
function parseData(text, maxDepth = 3) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_BYTES)
    fail('too large to verify: maximum 32768 bytes');
  return parseStrictJson(text, {
    maxDepth,
    maxLength: MAX_BYTES,
    integerLiterals: true,
  });
}
export function loadSpec(dir, id) {
  if (!validId(id)) fail('invalid slot ID');
  const item = readBaseJson(join(dir, id + '.json'));
  if (item.item_id !== id || item.slot_path !== 'assemblies/' + id + '.json')
    fail('base item ID and slot_path must agree');
  const s = item.spec;
  if (!s || typeof s !== 'object' || Array.isArray(s))
    fail(`base item ${id} needs a survey spec object`);
  if (!integer(s.min_shards, 2, 160) || !integer(s.max_shards, 2, 160))
    fail(`base item ${id} needs integer min_shards and max_shards from 2 to 160`);
  if (s.max_shards !== s.min_shards)
    fail(`base item ${id} must set min_shards and max_shards to the same count (got ${s.min_shards} and ${s.max_shards})`);
  if (!integer(s.min_color_match, MIN_TRAY_PIGMENT_MATCH, 16))
    fail(`base item ${id} needs an integer pigment floor from ${MIN_TRAY_PIGMENT_MATCH} to 16`);
  if (
    !['starter', 'standard', 'showcase'].includes(s.tier) ||
    typeof s.board !== 'string' ||
    !/^[a-z]+(?:-[a-z]+)*$/.test(s.board) ||
    !integer(s.min_cycles, 1, 300) ||
    !integer(s.min_joins, 1, 320) ||
    !integer(s.min_seam_mm, 1, 10000) ||
    s.max_components !== 1 ||
    s.max_seam_err !== 0 ||
    !integer(s.min_distance_pct, 1, 100) ||
    typeof s.survey !== 'string'
  )
    fail('invalid base survey limits');
  return s;
}
const boardCache = new Map();
export function loadBoard(name) {
  if (!boardCache.has(name)) {
    if (!/^[a-z]+(?:-[a-z]+)*$/.test(name)) fail('invalid tray name');
    const b = JSON.parse(
      decode(readBoundedFile(join(ROOT, 'boards', name + '.json'), 300000)),
    );
    if (b.name !== name || !Array.isArray(b.shards) || b.shards.length > 160)
      fail('invalid base tray');
    // Certify the centre fan, coordinate envelope and winding before trusting collision data.
    for (const s of b.shards) {
      if (
        !integer(s.edges.length, 4, 8) ||
        s.edges.some(
          (e) =>
            e.points.length < 4 ||
            e.points.length > 12 ||
            typeof e.band !== 'string' ||
            !/^[a-f0-9]{16}$/.test(e.band),
        )
      )
        fail('invalid base fracture data');
      for (const [i, e] of s.edges.entries()) {
        const next = s.edges[(i + 1) % s.edges.length].points[0];
        if (String(e.points.at(-1)) !== String(next))
          fail('base outline is open');
        for (let j = 0; j < e.points.length - 1; j++) {
          const [x, y] = e.points[j],
            [u, v] = e.points[j + 1],
            [cx, cy] = s.center;
          if (
            ![x, y, cx, cy].every((n) => integer(n, -4000, 4000)) ||
            (x - cx) * (v - cy) - (y - cy) * (u - cx) <= 0
          )
            fail('invalid base triangle fan');
        }
      }
    }
    certifyUniqueMates(b);
    boardCache.set(name, b);
  }
  return boardCache.get(name);
}
export function joinKey(j) {
  return [j.a + ':' + j.edge_a, j.b + ':' + j.edge_b].sort().join('/');
}
function doubledShardArea(shard) {
  let area = 0;
  for (const { points } of shard.edges) {
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1], [u, v] = points[i];
      area += x * v - u * y;
    }
  }
  return area;
}

function compareRestoredArea(piece, prior, percent, board) {
  const areas = new Map(board.shards.map(s => [s.id, doubledShardArea(s)]));
  const priorPoses = new Map(prior.placements.map(p => [p.shard, p]));
  let total = prior.placements.reduce((sum, p) => sum + areas.get(p.shard), 0);
  let common = 0;
  const aligned = new Map();
  for (const p of piece.placements) {
    const area = areas.get(p.shard);
    total += area;
    const other = priorPoses.get(p.shard);
    if (!other) continue;
    // A shared shard's local frame determines exactly one motion from prior
    // to candidate. Sum the painted area that agrees under each such motion.
    const quarter = ((p.angle_mdeg - other.angle_mdeg + 360000) % 360000) / 90000;
    const [x, y] = rotate([other.x, other.y], quarter);
    const motion = [quarter, p.x - x, p.y - y].join(',');
    const sum = (aligned.get(motion) ?? 0) + area;
    aligned.set(motion, sum);
    common = Math.max(common, sum);
  }
  const union = total - common, difference = union - common;
  if (100 * difference < percent * union)
    fail(`compare assemblies/${prior.id}.json: ${difference}/${union} different restored area under the best rigid alignment; need ${percent}% (choose a different region or extend the restoration)`);
}

export function distinct(piece, prior, percent, board) {
  if (piece.board !== prior.board) return;
  const a = new Set(piece.joins.map(joinKey)),
    b = new Set(prior.joins.map(joinKey));
  const common = [...a].filter((k) => b.has(k)).length,
    union = a.size + b.size - common;
  if (
    common === a.size ||
    common === b.size ||
    100 * (union - common) < percent * union
  )
    fail(
      `compare assemblies/${prior.id}.json: ${union - common}/${union} different seams; need ${percent}% distance and a unique seam in each survey`,
    );
  compareRestoredArea(piece, prior, percent, board ?? loadBoard(piece.board));
}
export function judge(text, id, s, board = loadBoard(s.board)) {
  const p = parseData(text);
  fields(p, ['id', 'board', 'title', 'placements', 'joins'], 'assembly');
  if (!validId(id) || p.id !== id || p.board !== s.board)
    fail('id and board must match the base slot');
  if (
    typeof p.title !== 'string' ||
    [...p.title].length > 60 ||
    !/^\p{L}[\p{L}\p{M}\p{N} '’-]*(?<![ '’-])(?![\s\S])/u.test(p.title) ||
    /\p{Default_Ignorable_Code_Point}/u.test(p.title)
  )
    fail('use a plain title of 1–60 characters beginning with a letter');
  const list = p.placements;
  if (!Array.isArray(list)) fail('placements must be an array');
  if (list.length !== s.min_shards)
    fail(`placed ${list.length} shards; this slot needs exactly ${s.min_shards}`);
  if (!Array.isArray(p.joins)) fail('joins must be an array');
  if (p.joins.length > 320) fail('too large to verify: at most 320 joins');
  const pieces = new Map(board.shards.map((v) => [v.id, v])),
    placed = new Map(),
    solids = [];
  for (const t of list) {
    fields(t, ['shard', 'x', 'y', 'angle_mdeg'], 'placement');
    if (typeof t.shard !== 'string') fail('placement shard must be a shard ID string');
    if (!pieces.has(t.shard) || placed.has(t.shard))
      fail('place each known shard once: ' + t.shard);
    if (
      !integer(t.x, -100000, 100000) ||
      !integer(t.y, -100000, 100000) ||
      ![0, 90000, 180000, 270000].includes(t.angle_mdeg)
    )
      fail('use integer tenths within ±100000 and an exact quarter turn');
    const mesh = solid(pieces.get(t.shard), t);
    for (const prior of solids)
      if (overlap(prior.mesh, mesh))
        fail('interior overlap between ' + prior.id + ' and ' + t.shard);
    solids.push({ mesh, id: t.shard });
    placed.set(t.shard, t);
  }
  const used = new Set(),
    links = new Map(list.map((t) => [t.shard, new Set()])),
    metrics = [];
  for (const j of p.joins) {
    fields(j, ['a', 'edge_a', 'b', 'edge_b'], 'join');
    if (j.a === j.b || !placed.has(j.a) || !placed.has(j.b))
      fail('join two different placed shards');
    const edges = [];
    for (const [id, index] of [
      [j.a, j.edge_a],
      [j.b, j.edge_b],
    ]) {
      if (!integer(index, 0, pieces.get(id).edges.length - 1))
        fail('edge index must exist on ' + id);
      const key = id + ':' + index;
      if (used.has(key)) fail('edge used twice: ' + key);
      used.add(key);
      edges.push(pieces.get(id).edges[index]);
    }
    const m = seamCheck(...edges, placed.get(j.a), placed.get(j.b));
    if (m.match < s.min_color_match)
      fail(
        `${joinKey(j)} matches ${m.match}/16 colours, needs ${s.min_color_match}/16`,
      );
    metrics.push(m);
    links.get(j.a).add(j.b);
    links.get(j.b).add(j.a);
  }
  const seen = new Set(),
    stack = [list[0].shard];
  while (stack.length) {
    const v = stack.pop();
    if (seen.has(v)) continue;
    seen.add(v);
    stack.push(...links.get(v));
  }
  if (seen.size !== list.length)
    fail(
      `only ${seen.size}/${list.length} shards connected; join a single island`,
    );
  const joins = p.joins.length,
    neighbours = [...links.values()].reduce((sum, adjacent) => sum + adjacent.size, 0) / 2,
    cycles = neighbours - list.length + 1,
    seam = metrics.reduce((sum, m) => sum + m.length, 0) / 1000;
  if (joins < s.min_joins || cycles < s.min_cycles)
    fail(
      `${joins} joins and ${cycles} loops; need ${s.min_joins} joins and ${s.min_cycles} loops`,
    );
  if (seam < s.min_seam_mm)
    fail(`${seam} mm verified; need ${s.min_seam_mm} mm`);
  if (board.surveys[id] !== s.survey || !used.has(s.survey))
    fail('record assigned survey edge ' + s.survey);
  for (const [other, mark] of Object.entries(board.surveys))
    if (other !== id && used.has(mark))
      fail('leave ' + mark + ' unrecorded for ' + other);
  return {
    piece: p,
    stats: {
      board: p.board,
      shards: list.length,
      total: board.total,
      joins,
      seam,
      cycles,
      max_err: 0,
      metrics,
    },
  };
}
export function checkAgainstBase({ text, itemId, existing, specs, skipId }) {
  const legacy = readBaseJson(join(ROOT, 'desk/legacy.json'));
  if (!Array.isArray(legacy) || legacy.length)
    fail('this catalogue has no legacy exemptions');
  if (!statSync(existing).isDirectory())
    fail('missing base assemblies directory');
  const spec = loadSpec(specs, itemId),
    result = judge(text, itemId, spec);
  const inventory = [];
  for (let i = 1; i <= 33; i++) {
    const id = 'm' + String(i).padStart(3, '0');
    if (id === skipId) continue;
    let bytes;
    try {
      bytes = readBytes(join(existing, id + '.json'));
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
    try {
      const other = judge(decode(bytes), id, loadSpec(specs, id));
      for (const prior of inventory)
        distinct(other.piece, prior, spec.min_distance_pct);
      distinct(result.piece, other.piece, spec.min_distance_pct);
      inventory.push(other.piece);
    } catch (e) {
      fail('base assemblies/' + id + '.json: ' + e.message);
    }
  }
  return result;
}
export function statsSummary(id, s) {
  return `${id} (board=${s.board}, shards=${s.shards}/${s.total}, joins=${s.joins}, seam=${s.seam.toFixed(3)}mm, max_err=0mm)`;
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(
      ['gate', 'out', 'id', 'existing', 'specs'].map((name) => [
        name,
        { type: 'string' },
      ]),
    ),
  });
  const out = values.out ? resolve(values.out) : null;
  let itemId;
  try {
    let file;
    let metadata;
    let skipId;
    if (values.gate) {
      if (!out || positionals.length || values.id)
        fail('use --gate and --out without a positional file or --id');
      metadata = parseData(decode(readBytes(values.gate)), 4);
      itemId = metadata?.item_id;
      if (!validId(itemId) || metadata.path !== `assemblies/${itemId}.json`)
        fail('gate.json needs a valid matching item id and slot path');
      if (metadata.kind === 'remove') {
        // The gate verified desk identity and the deletion. No contribution is read.
        return finish(out, {
          stage: 'assembly',
          kind: 'remove',
          accepted: true,
          item_id: itemId,
          summary: `removal of assemblies/${itemId}.json by the desk`,
        });
      }
      if (metadata.kind !== 'add') fail('gate.json has an unknown kind');
      if (metadata.file !== 'submission.json')
        fail('gate.json must name the fixed submission.json file');
      if (!values.existing || !values.specs)
        fail('CI needs --existing and --specs from the base checkout');
      file = join(dirname(values.gate), 'submission.json');
    } else {
      if (positionals.length !== 1) {
        console.log(
          'usage: node tools/desk-check/assembly.mjs <assembly.json> [--id m004] [--existing assemblies] [--specs desk/items]',
        );
        return 2;
      }
      [file] = positionals;
      itemId = values.id ?? basename(file, '.json');
      if (!validId(itemId) || basename(file) !== itemId + '.json')
        fail('the file name must be the slot ID followed by .json');
    }

    const existing = resolve(values.existing ?? join(ROOT, 'assemblies'));
    if (
      !metadata &&
      validId(itemId) &&
      resolve(file) === join(existing, `${itemId}.json`)
    )
      skipId = itemId;
    const bytes = readBytes(file);
    if (
      metadata &&
      (metadata.bytes !== bytes.length ||
        metadata.sha256 !== createHash('sha256').update(bytes).digest('hex'))
    ) {
      fail(
        'submission.json does not match the size and digest recorded by the gate',
      );
    }
    const { stats } = checkAgainstBase({
      text: decode(bytes),
      itemId,
      existing,
      skipId,
      specs: resolve(values.specs ?? join(ROOT, 'desk', 'items')),
    });
    return finish(out, {
      stage: 'assembly',
      accepted: true,
      item_id: itemId,
      summary: statsSummary(itemId, stats),
    });
  } catch (error) {
    return finish(out, {
      stage: 'assembly',
      accepted: false,
      reason:
        error.code === 'ENOENT'
          ? 'the gate or assembly file was not found'
          : error.message,
    });
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = main();
