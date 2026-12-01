import { pigmentMatches, rotate } from '../../src/geometry.js';

export const MIN_TRAY_PIGMENT_MATCH = 12;
const MAX_CANDIDATE_VISITS = 65536;

function signature(points, quarter) {
  const [x, y] = points[0];
  return points.map(([u, v]) => rotate([u - x, v - y], quarter)).join(',');
}

// The base loader has already bounded and validated the shard and edge data.
// Index whole polylines so only exact reverse shapes reach the pigment check.
export function certifyUniqueMates(board) {
  const endpoints = [];
  const byShape = new Map();
  for (const shard of board.shards) {
    for (const [index, edge] of shard.edges.entries()) {
      if (edge.border) continue;
      const endpoint = { shard: shard.id, label: `${shard.id}:${index}`, edge };
      endpoints.push(endpoint);
      for (let quarter = 0; quarter < 4; quarter++) {
        const key = signature(edge.points, quarter);
        if (!byShape.has(key)) byShape.set(key, new Set());
        byShape.get(key).add(endpoint);
      }
    }
  }

  let remaining = MAX_CANDIDATE_VISITS;
  for (const { shard, label, edge } of endpoints) {
    const candidates = byShape.get(signature(edge.points.toReversed(), 0));
    if (!candidates) continue;
    remaining -= candidates.size;
    if (remaining < 0)
      throw Error(
        `tray ${board.name} exceeds the ${MAX_CANDIDATE_VISITS} fracture mate candidate budget`,
      );
    let mate;
    for (const other of candidates) {
      if (
        other.shard === shard ||
        pigmentMatches(edge.band, other.edge.band) < MIN_TRAY_PIGMENT_MATCH
      )
        continue;
      if (mate)
        throw Error(
          `tray ${board.name} fracture ${label} has multiple eligible mates (${mate} and ${other.label}) at ${MIN_TRAY_PIGMENT_MATCH}/16 colours`,
        );
      mate = other.label;
    }
  }
}
