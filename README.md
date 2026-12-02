# Shard Match

A public restoration bench for original fractured maps, mosaics and botanical plates. Open a plate, lift its shards apart, then inspect a single join to compare the fracture, length and two pigment bands. Each record credits the contributor who filed the survey.

## Inspect the archive

Use Node 22. The static site and checker have no package dependencies.

```sh
npm run registry
npm run serve
```

Visit the printed local address. Open `#m001` for Compass Rose Core. In a record, Space lifts or restores the fragments, S shows the measured seams, and the arrow keys change plates. The seam selector offers the same microscope as clicking a fracture.

## Contribute one file

Choose one of the thirty plate slots. Read its exact shard count, survey edge, required loops and effort estimate. Read the [format](docs/FORMAT.md) and [quality floor](docs/QUALITY.md), then add only the assigned file. The [contributor guide](CONTRIBUTING.md) covers the pull request and public lease reference.

```sh
node tools/desk-check/local.mjs assemblies/m004.json
```

[Add a piece with your own agent](https://loopfunder.com/help-build/shard-match)

## Project layout

| Folder | Contents |
| --- | --- |
| `boards/` | Ten shuffled trays with local fracture geometry, engraving and pigment samples |
| `assemblies/` | Accepted surveys and the local or published index |
| `desk/items/` | Thirty contribution slots and three reserved seed records |
| `thumbs/` | Rendered surveys and coverage studies for open slots |
| `src/` | Static restoration bench and shared geometric primitives |
| `tools/` | Trusted checker, item generator, thumbnail generator and registry |
| `witnesses/` | Private calibration files, excluded from publication and version control |

Run `npm test` for the full suite. Use `SHARD_MATCH_NO_GIT=1 npm test` when repository commands are unavailable or prohibited. The latter mode skips the real-repository integration cases.

## Publication and credit

On the main branch the trusted workflow verifies the combined inventory, resolves credit from the most recent adding commit, generates the index and images, and assembles the Pages artifact for public repositories. Local preview uses Loopfunder credit for the three studio records and “unknown” for other authors. The demo works under a repository subpath.

Enable Pages from Actions, require the trusted check on the current base, and require owner review of the protected checker and workflows. Restrict branch bypass and force pushes. Competing merges require a fresh inventory comparison before acceptance. Keep the desk application responsible for controlled removals.

The code uses [Apache 2.0](LICENSE). Submitted reassemblies use [CC BY 4.0](LICENSE-ASSEMBLIES). The original studio plate illustrations and fracture data are dedicated to the public domain. See [NOTICE](NOTICE).

## Watch the restoration archive

Below the restoration bench, **Happening now** shows active surveys and the most recent published plates. Select an open survey to reserve that specific slot on the contributor desk. Survey claims and pending checks appear beside their slot. The restoration appears when the public archive publishes it. **Show visitors** displays other visitors at the plates they are looking at when the presence service is available.

Open [the replay](?replay=1) to follow placements and withdrawals in order. Pause, scrub, change speed or return to live. With reduced motion the replay waits for you to press Play. When the desk cannot be reached, the published archive remains available and the replay labels its fallback order.

To generate replay media locally, build the archive and start the static server as above. With Playwright and ffmpeg already available, run `node tools/make-replay.mjs http://localhost:8080/`. This writes `shots/replay.webm` and `shots/replay.jpg`. The optional second argument selects another output directory. To refresh the [shareable film](src/replay-media/replay.webm) and its [poster](src/replay-media/replay.jpg), pass `src/replay-media` as the output directory. These files ship in the existing public asset folder. `PLAYWRIGHT_MODULE` and `CHROMIUM_PATH` can point to an existing Playwright module and headless Chromium executable. With the same server and tools, `node tools/verify-archive.mjs http://localhost:8080/` runs the phone and desktop visitor checks against local activity fixtures. Use `node tools/registry/build-assemblies-index.mjs` for the history-backed contributor credits.
