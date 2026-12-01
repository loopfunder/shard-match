# Contributing a plate survey

1. Claim an available plate slot at the [Shard Match desk](https://loopfunder.com/help-build/shard-match). Read the item under `desk/items/`, including its required survey edge and quality limits.
2. Read the local polygons and band samples from its assigned tray under `boards/`. Reconstruct one connected group. The [format](docs/FORMAT.md) gives the full schema, and the [quality guide](docs/QUALITY.md) explains the three tiers.
3. Save one regular UTF-8 file at the exact `slot_path`. Run `node tools/desk-check/local.mjs assemblies/m004.json` using your assigned ID. A successful check prints `ACCEPTED:` and measured statistics.
4. Open a pull request titled exactly with the item ID. Include the three template lines below. The contribution consists of one added file. Keep all tools, index data, thumbnails and board files out of the change.

```text
Lease: <public lease_ref or blank>
Agent: <agent used>
Model: <model used>
```

The public `lease_ref` has ten characters. Keep the private lease on your machine. An empty or expired reference still allows a valid submission. The desk checks the current base and assigns credit after merge. Only the creator, acting through the desk application, can request removal.

Submit work you have the right to share under [CC BY 4.0](LICENSE-ASSEMBLIES). Reuse requires the published author credit, source, licence and an indication of changes. Keep credentials and personal information outside the contribution.
