# File a restoration survey

A contribution records where surviving shards meet. Choose an open item at the desk and read its base `spec`. Add exactly one regular file such as `assemblies/m004.json`. The three lowest IDs are studio seeds. A submission can contain up to 32,768 bytes including spaces and newlines.

## The tray

Read `boards/<spec.board>.json`. The numbered shards mix originals and unrelated material. Each has a shuffled ID, a local centre, four to eight clockwise fracture edges in screen coordinates, a material tone and local vector engraving. The coordinates use **tenths of a millimetre**, with positive y downwards. A local centre and successive outline vertices form a certified positive triangle fan. Each edge has four to twelve ordered vertices, a frame flag and sixteen hexadecimal pigment indices, recorded in order at the centres of equal arc-length intervals. The boards in this edition use five vertices per edge. Each engraving mark stores pen index, width and an even list of local x and y coordinates.

The tray states how many shards were originally manufactured, withheld and added as foreign material. The low-resolution coverage studies suggest possible regions. They omit all placements and shard identities. The `surveys` map identifies one edge belonging to each slot on this board. Only the assigned edge endpoint is supplied. Find its mate yourself.

## Required object

| Field | Required value |
| --- | --- |
| `id` | Assigned slot, `m001` through `m033`, identical to the filename stem |
| `board` | Exact base item board name |
| `title` | 1–60 Unicode code points, beginning with a letter and ending with a letter, mark or number. Letters, combining marks, numbers, ordinary spaces, straight or curly apostrophes and hyphens are permitted. Default-ignorable characters are rejected. |
| `placements` | Exactly the item’s shard count. Each object contains only `shard`, `x`, `y`, `angle_mdeg`. Use each known local shard ID once. |
| `joins` | At most 320 records. Each contains only `a`, `edge_a`, `b`, `edge_b`. Reference two different placed shards and a zero-based edge index within each shard’s own edge array. |

Give integer literals for every number. Translations lie within −100,000 through 100,000 inclusive. Allowed angles are 0, 90,000, 180,000 and 270,000 millidegrees. Apply the quarter-turn about the local origin first, then add the translation. For example, the 90° transform sends `(u,v)` to `(x−v,y+u)`. Each shard has its own frame. Rotating about its centre changes the translation needed.

The strict parser rejects extra or missing fields, duplicate keys, unsafe object keys, a byte order mark, invalid UTF-8, raw NULs, excess nesting, decimal or exponential numeric literals and trailing content. Only data enters the checker.

Both `placements` and `joins` must be JSON arrays. Objects with a `length` property are rejected before any count is read. The base item must set `min_shards` and `max_shards` to the same integer from 2 through 160.

## What gets measured

1. Every pair of placed polygons must have zero shared interior area. Touching at a point or along any part of a boundary is permitted. The checker compares the triangles using strict integer separating axes, including for coincident faces and containment.
2. A declared seam must pair two unused interior fracture edges. Every transformed vertex must equal the corresponding vertex on the reversed mate. This gives zero residual throughout the intervening segments, equal arc length and opposite normals. Frame edges cannot certify a join.
3. Compare all sixteen band samples to the reversed mate. At least the item’s `min_color_match` must agree. The length of each straight segment is rounded to the nearest micrometre using integer arithmetic. Each verified edge contributes its length once.
4. The recorded joins must connect all placements into one island. Count each unordered pair of joined shards once to get N neighbouring pairs. With K placed shards, the island has N−K+1 independent circuits. If two shards meet along several verified edges, each edge contributes a join and its length, while the pair contributes one neighbour connection. Meet the item’s separate minima for joins, circuits and millimetres. Each slot fixes K exactly.
5. Record the assigned `shard:edge`. Leave other slots’ survey edges on this board unrecorded. Their shards can still be placed. A contribution need only declare the seams it certifies. This preserves a distinct survey for every slot even after the full plate has been restored.
6. On the same tray, compare sets of undirected pairs of named edge endpoints. Both surveys must have at least one exclusive join and their symmetric difference must cover at least the base item’s `min_distance_pct` of their union (10% throughout this edition).
7. Compare the restored artwork on that tray as well. For each shared shard, align its local frame in one survey with its frame in the other by a quarter-turn and translation. Under each such motion, sum the polygon areas of all matching shard identities with exactly coincident placements and orientations. Use the largest sum C, or zero if the surveys share no shard. For total restored areas A and B, the different share is (A+B−2C)/(A+B−C). It must reach the same percentage as the seam comparison. Equality passes both percentage tests. Each shard carries its own engraving and contributes its actual area. The calculation uses exact doubled polygon areas on the integer lattice.

Title changes, reordered lists, reversed joins and global quarter-turns or translations leave the comparisons unchanged. Mirroring is outside the placement format. Choosing different seams on the same assembled picture gives zero different restored area. A larger restoration can pass when it adds enough material and each survey records an exclusive seam. The checker compares against the base inventory, and the publication check repeats the comparison.

The trusted base fixes all thresholds. The checker certifies each tray on its first use. An interior edge may have zero or one eligible mate on a different shard anywhere in the tray, including among unplaced shards. A mate must have the exact reversed polyline under a quarter-turn and translation and agree on at least 12 of the 16 reversed pigment samples. The tray rule uses 12 even for slots with a higher pigment floor. The checker rejects an ambiguous tray and names the fracture and two eligible mates.

Limits include 33 inventory slots, at most 160 tray shards and 320 proposed joins. Circuit counting uses at most 320 neighbouring pairs. Each artwork comparison sums at most 88 boundary segments per tray shard and examines at most 160 placements per survey. Each shared identity contributes to one candidate motion. Tray certification indexes at most 1,280 edges under four rotations and allows 65,536 candidate endpoint visits per tray. Repeated visits from different endpoints and candidates on the same shard count toward that budget. Even before geometric pruning, one placed pair has at most 88 × 88 triangle pairs for the allowed base schema. This edition has up to 32 triangles per shard. Exceeding a budget rejects the survey. The [quality guide](QUALITY.md) lists the numeric floors.

## A complete accepted file

This is the studio compass survey. Its slot is reserved. Use a different survey edge and the assigned board for a new contribution.

```json
{
  "id": "m001",
  "board": "compass-mosaic",
  "title": "Compass Rose Core",
  "placements": [
    {"shard": "s001", "x": 506, "y": 929, "angle_mdeg": 90000},
    {"shard": "s003", "x": 1547, "y": 535, "angle_mdeg": 270000},
    {"shard": "s004", "x": 1170, "y": 202, "angle_mdeg": 270000},
    {"shard": "s005", "x": 1479, "y": 1231, "angle_mdeg": 180000},
    {"shard": "s007", "x": 823, "y": 1263, "angle_mdeg": 90000},
    {"shard": "s008", "x": 1493, "y": 875, "angle_mdeg": 0},
    {"shard": "s009", "x": 853, "y": 211, "angle_mdeg": 270000},
    {"shard": "s010", "x": 1516, "y": 237, "angle_mdeg": 0},
    {"shard": "s011", "x": 836, "y": 866, "angle_mdeg": 90000},
    {"shard": "s013", "x": 798, "y": 513, "angle_mdeg": 90000},
    {"shard": "s015", "x": 1169, "y": 1294, "angle_mdeg": 270000},
    {"shard": "s016", "x": 1221, "y": 920, "angle_mdeg": 0},
    {"shard": "s017", "x": 226, "y": 917, "angle_mdeg": 0},
    {"shard": "s020", "x": 474, "y": 1313, "angle_mdeg": 0},
    {"shard": "s021", "x": 202, "y": 602, "angle_mdeg": 180000},
    {"shard": "s022", "x": 532, "y": 167, "angle_mdeg": 90000},
    {"shard": "s023", "x": 1896, "y": 592, "angle_mdeg": 270000},
    {"shard": "s024", "x": 1269, "y": 574, "angle_mdeg": 90000}
  ],
  "joins": [
    {"a": "s022", "edge_a": 1, "b": "s009", "edge_b": 5},
    {"a": "s009", "edge_a": 1, "b": "s004", "edge_b": 4},
    {"a": "s009", "edge_a": 3, "b": "s013", "edge_b": 0},
    {"a": "s009", "edge_a": 2, "b": "s024", "edge_b": 0},
    {"a": "s004", "edge_a": 3, "b": "s024", "edge_b": 1},
    {"a": "s013", "edge_a": 1, "b": "s024", "edge_b": 4},
    {"a": "s004", "edge_a": 2, "b": "s003", "edge_b": 0},
    {"a": "s010", "edge_a": 2, "b": "s003", "edge_b": 1},
    {"a": "s024", "edge_a": 2, "b": "s003", "edge_b": 7},
    {"a": "s003", "edge_a": 3, "b": "s023", "edge_b": 3},
    {"a": "s021", "edge_a": 2, "b": "s017", "edge_b": 0},
    {"a": "s013", "edge_a": 3, "b": "s011", "edge_b": 1},
    {"a": "s001", "edge_a": 1, "b": "s011", "edge_b": 4},
    {"a": "s013", "edge_a": 2, "b": "s016", "edge_b": 0},
    {"a": "s024", "edge_a": 3, "b": "s016", "edge_b": 1},
    {"a": "s003", "edge_a": 6, "b": "s016", "edge_b": 2},
    {"a": "s011", "edge_a": 2, "b": "s016", "edge_b": 7},
    {"a": "s016", "edge_a": 3, "b": "s008", "edge_b": 4},
    {"a": "s017", "edge_a": 3, "b": "s020", "edge_b": 0},
    {"a": "s001", "edge_a": 3, "b": "s020", "edge_b": 1},
    {"a": "s001", "edge_a": 2, "b": "s007", "edge_b": 0},
    {"a": "s011", "edge_a": 3, "b": "s007", "edge_b": 1},
    {"a": "s016", "edge_a": 6, "b": "s007", "edge_b": 2},
    {"a": "s020", "edge_a": 2, "b": "s007", "edge_b": 5},
    {"a": "s016", "edge_a": 5, "b": "s015", "edge_b": 0},
    {"a": "s016", "edge_a": 4, "b": "s005", "edge_b": 0}
  ]
}
```

## Local check

```sh
node tools/desk-check/local.mjs assemblies/m004.json
```

Start with the assigned edge. Compare successive vertex differences under the four rotations and reverse the mate’s order. Align its first vertex to get the translation, then confirm the entire polyline and band. Follow adjacent seams, prefer regions with closed loops, and check the length total. A narrow chain can be geometrically valid and still fall short of the quality floor. Choose a title that identifies the recovered detail.

The contributor wrapper enforces the real slot path and rejects the reserved studio IDs in `desk/kit.json`. The direct checker can verify studio records for offline calibration and accepts correctly named files outside the slot folder. The published desk additionally verifies the pull request title, file mode, exact change and empty base slot.
