# The restoration floor

A row of six shards has five neighbouring pairs and zero circuits, even if each contact separates into two measured edges. A two-by-three panel joined across all seven neighbouring pairs closes two independent routes through the shards. The checker measures these routes, the geometry and the extent of the restored illustration. Visitors judge how clearly a survey recovers a recognisable detail in the engraving. A circuit can surround a junction in an intact panel or follow a path around missing material.

| Open slots | Points | Exact share of surviving originals | Required independent loops | Band agreement | Effort estimate |
| --- | ---: | --- | --- | --- | --- |
| Starter · m004–m013 | 1 | 40%, rounded up · 9–50 shards | ceil(0.06 × K), 1–3 | 12/16 | 12 min · light |
| Standard · m014–m023 | 3 | 73%, rounded up · 16–90 shards | ceil(0.11 × K), 2–10 | 13/16 | 30 min · standard |
| Showcase · m024–m033 | 6 | 100% · 21–123 shards | ceil(0.20 × K), 5–25 | 14/16 | 55 min · heavy |

Each tier has ten open slots at launch. K is the assigned shard count. Every tier requires one connected island with at least K−1 plus the required loops in distinct neighbouring pairs. Each verified join counts once toward the item's join and length floors. Every survey also needs zero geometric residual, zero interior overlap and the marked survey edge. The minimum verified length in millimetres is floor(95 × required joins / ceil(sqrt(original board count / 1.38))). The published item records the resulting integer. Private witnesses pass all thirty sets of limits together.

Every same-tray comparison needs an exclusive seam in each survey, at least 10% different seams and at least 10% different restored area. Moving or rotating the entire study preserves the shared area. For example, two surveys with 19 seams each and 18 in common differ by 2 of 20 seams. If the assembled picture is identical, they fail on area. A larger study that adds a border strip covering exactly one tenth of the finished area meets the area floor, provided the earlier patch occupies the rest in matching poses. The seam rules still apply. The [format](FORMAT.md) gives the calculation for overlapping crops.

The checker requires one exact K in the base item and actual arrays for placements and joins. Every interior fracture edge must have at most one mate on another shard with an exact reversed shape and at least 12/16 matching pigment samples. This rule applies to the whole tray. After the tray passes, each recorded join still has to meet its own tier’s pigment floor. Tray certification rejects work beyond 65,536 candidate endpoint visits per tray.

| Board | Starter K / J / mm | Standard K / J / mm | Showcase K / J / mm |
| --- | --- | --- | --- |
| compass-mosaic | 9 / 9 / 171 | 16 / 17 / 323 | 21 / 25 / 475 |
| ceramic-tile | 12 / 12 / 228 | 21 / 23 / 437 | 28 / 33 / 627 |
| botanical-plate | 14 / 14 / 221 | 26 / 28 / 443 | 35 / 41 / 649 |
| sundial-stone | 17 / 18 / 285 | 31 / 34 / 538 | 42 / 50 / 791 |
| harbor-chart | 18 / 19 / 257 | 33 / 36 / 488 | 45 / 53 / 719 |
| star-planisphere | 23 / 24 / 325 | 41 / 45 / 610 | 56 / 67 / 909 |
| architectural-plan | 27 / 28 / 332 | 49 / 54 / 641 | 66 / 79 / 938 |
| textile-sampler | 32 / 33 / 348 | 58 / 64 / 675 | 79 / 94 / 992 |
| fresco-medallion | 39 / 41 / 432 | 71 / 78 / 823 | 96 / 115 / 1213 |
| grand-cartouche | 50 / 52 / 449 | 90 / 99 / 855 | 123 / 147 / 1269 |

The compass starter needs nine shards, nine joins and at least 171 mm of recorded seam. The passing private study closes one loop. Keeping those nine placements and submitting only a spanning tree leaves eight joins and zero loops, so it fails. The same test removes every closure from a passing standard and showcase survey and checks the rejection.

The three studio studies have individual standard specifications for their curated fragment counts. Their slots are reserved by both the contributor command and the publication gate. The direct checker can verify the studio studies for calibration. The base legacy list is empty and all records are checked.

Run the exact local rule with your slot path.

```sh
node tools/desk-check/local.mjs assemblies/m004.json
```

Use the [full format and worked example](FORMAT.md) for the transform convention, pigment order, copy rule and file limits.
