import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { credit, addedCredit } from './history.mjs';
import { loadProject } from '../desk-check/lib/common.mjs';
import { judge, loadSpec } from '../desk-check/assembly.mjs';
import { makeThumbs } from '../make-thumbs.mjs';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const authorFrom = (record) =>
  credit(record, loadProject(join(ROOT, 'desk/project.json')).desk_bot_id);
export const addedBy = (file, root = ROOT) =>
  addedCredit('assemblies/' + file, root);
export { handleFrom, parseLog } from './history.mjs';
export function main() {
  const at = (path) => join(ROOT, path),
    json = (path) => JSON.parse(readFileSync(at(path)));
  const pieces = [],
    slots = [],
    briefs = [],
    published = new Set(readdirSync(at('assemblies'))),
    reserved = json('desk/kit.json').seedIds;
  for (const file of readdirSync(at('desk/items')).sort()) {
    const item = json('desk/items/' + file);
    if (!published.has(file)) {
      if (!reserved.includes(item.item_id)) slots.push(item);
      continue;
    }
    if (!reserved.includes(item.item_id)) {
      const { item_id, title, points, detail, spec } = item;
      briefs.push({ item_id, title, points, detail, spec: { board: spec.board, survey: spec.survey, min_shards: spec.min_shards } });
    }
    const { piece, stats } = judge(
      readFileSync(at(item.slot_path), 'utf8'),
      item.item_id,
      loadSpec(at('desk/items'), item.item_id),
    );
    const author =
      authorFrom(process.argv.includes('--local') ? {} : addedBy(file)) ??
      (Number(piece.id.slice(1)) <= 3 ? 'Loopfunder' : 'unknown');
    pieces.push({ ...piece, author, stats, tier: item.detail.tier });
  }
  const index = { pieces, slots, briefs };
  makeThumbs(index);
  writeFileSync(at('assemblies/index.json'), JSON.stringify(index) + '\n');
  console.log(
    `Indexed ${pieces.length} restorations and ${slots.length} open surveys.`,
  );
}
