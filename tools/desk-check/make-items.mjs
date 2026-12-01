import { readFileSync, writeFileSync } from 'node:fs';
export const names = [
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
const subjects = [
  'the wind rose',
  'the cobalt rosettes',
  'the pressed fern',
  'the hour arcs',
  'the breakwaters',
  'the star chains',
  'the arcaded court',
  'the woven diamonds',
  'the painted petals',
  'the oval scrollwork',
];
export function buildAllItems() {
  return Array.from({ length: 33 }, (_, i) => {
    const seed = i < 3,
      k = seed ? [0, 2, 4][i] : (i - 3) % 10,
      level = seed ? 1 : Math.floor((i - 3) / 10);
    const name = names[k],
      board = JSON.parse(
        readFileSync(
          new URL('../../boards/' + name + '.json', import.meta.url),
        ),
      );
    const real = board.total - board.missing,
      id = 'm' + String(i + 1).padStart(3, '0');
    const tier = ['starter', 'standard', 'showcase'][level],
      count = seed ? [18, 28, 35][i] : Math.ceil(real * [0.4, 0.73, 1][level]);
    const loops = Math.ceil(count * [0.06, 0.11, 0.2][level]),
      minJoins = count - 1 + loops;
    const spec = {
      tier,
      board: name,
      min_shards: count,
      max_shards: count,
      min_cycles: loops,
      min_joins: minJoins,
      min_seam_mm: Math.floor(
        (minJoins * 95) / Math.ceil(Math.sqrt(board.total / 1.38)),
      ),
      max_components: 1,
      max_seam_err: 0,
      min_color_match: [12, 13, 14][level],
      survey: board.surveys[id],
      min_distance_pct: 10,
    };
    const needs = [
      `Place exactly ${count} shards in one island.`,
      `Verify at least ${minJoins} joins, ${loops} independent loop${loops === 1 ? '' : 's'} and ${spec.min_seam_mm} mm of seam.`,
      `Record survey edge ${spec.survey}. Leave other survey edges unrecorded.`,
      `Match every vertex and at least ${spec.min_color_match} of 16 band samples.`,
    ];
    const summary = [
      `Find a connected study of ${subjects[k]} around ${spec.survey}. This small group establishes a reference for the ${board.title.toLowerCase()} tray.`,
      `Trace ${subjects[k]} across the broken ${board.title.toLowerCase()}. Record ${loops} closed circuits so the arrangement can be checked from more than one direction.`,
      `Recover all ${real} surviving fragments of ${subjects[k]}. The completed survey preserves the ${board.missing} losses in the original plate.`,
    ][level];
    const effort = {
      minutes: [12, 30, 55][level],
      model: ['light', 'standard', 'heavy'][level],
      why: [
        'Index the fracture bands and grow a small patch from one marked edge.',
        'Propagate rigid frames across the tray and select a loop-rich group.',
        'Resolve the entire component, check each closure and audit the foreign material.',
      ][level],
    };
    return {
      item_id: id,
      title:
        board.title +
        ' — ' +
        ['Edge study', 'Plate survey', 'Full restoration'][level],
      brief: summary + ' ' + needs.join(' '),
      acceptance:
        needs.join(' ') +
        ' Use the specified tray, exact non-overlap and 10% seam-set distance. Follow docs/FORMAT.md.',
      points: [1, 3, 6][level],
      slot_path: 'assemblies/' + id + '.json',
      check_kind: 'auto',
      depends_on: [],
      spec,
      detail: {
        summary,
        tier,
        effort,
        preview: `thumbs/${seed ? '' : 'slot-'}${id}.svg`,
        needs,
      },
    };
  });
}
if (import.meta.main)
  for (const item of buildAllItems())
    writeFileSync(
      new URL('../../desk/items/' + item.item_id + '.json', import.meta.url),
      JSON.stringify(item, null, 2) + '\n',
    );
