# Browser Runtime

Status: current operational reference. Last audited against the implementation
on December 20, 2026.

The app is a static site. Python runs at build time only: it exports each tiling
as data, and the browser runs every board from those files. There is no server
and no Python in the page.

For the rationale behind this design, read [DESIGN.md](DESIGN.md). For the
broader subsystem map, read [ARCHITECTURE.md](ARCHITECTURE.md).

## Runtime Shape

- [index.html](../index.html) holds the header and the wall's root element. A
  small inline script applies the saved theme before the first paint.
- [frontend/main.ts](../frontend/main.ts) fetches `standalone-bootstrap.json`,
  installs it, creates the wall backend for `wall-data/`, calls `initApp(...)`,
  and records `window.__appStartupMs`. If startup fails, the page says why.
- [frontend/app-runtime.ts](../frontend/app-runtime.ts) mounts the workspace
  router and the app menu and sets `window.__appReady` once the page is up.
- [frontend/standalone/wall-backend.ts](../frontend/standalone/wall-backend.ts)
  implements `SimulationBackend` from the exported files.

## The Exported Tilings

The build runs [tools/standalone_wall_data.py](../tools/standalone_wall_data.py),
which writes one file per tiling to `wall-data/` and an `index.json` of rules and
tilings. The browser downloads the index once and each tiling's file when a board
first needs it, and keeps what it downloaded for the rest of the visit.

- A patch tiling has the same board at every grid size, so its file holds that
  board: cells, adjacency, seed orders, and named-seed placements.
  [backend/simulation/seeding/patches.py](../backend/simulation/seeding/patches.py)
  sets how deep the patch is and, where its middle is a thin neck, which cell the
  seed starts from. Every other depth the sizing policy allows, up to the
  board-cell cap, has a file of its own (`<tiling>.depth-<n>.json`), so a link or
  pattern made at that depth opens. The browser downloads one only when a link or
  file names it.
- A repeating tiling has a different board at each size, so its file holds the
  repeating unit and each cell's neighbor steps.
  [frontend/standalone/wall-boards.ts](../frontend/standalone/wall-boards.ts)
  lays the unit out and places seeds, following Python's arithmetic exactly. The
  export fails if a tiling's adjacency does not actually repeat.

The export holds the neighbors a tiling is defined with. When a wall counts
corner neighbors too, `wall-boards.ts` finds them by matching the corners of the
exported outlines, for either kind of board. The parity test compares them with
the distances between the outlines and, for repeating tilings, with the counts
from the exact neighbor map.

[frontend/standalone/wall-engine.ts](../frontend/standalone/wall-engine.ts)
steps the rules, for playback, painting, and the Lab. It covers
every rule; a tiling-specific rule runs only on the tilings it names. Whirlpool
reads which neighbors lie inward and clockwise of each cell, as seen from the
middle of the board; the engine works that out from the cell centers the way
Python's rule frame does, so it needs nothing more in the export. A board may have its own width and height
(`board_sizes`), as an opened pattern does.

What the export cannot answer is refused with a message, never sent elsewhere: a
rule the engine lacks, a patch deeper than the export goes, or a board larger
than the cap.

[tests/unit/test_wall_engine_parity.py](../tests/unit/test_wall_engine_parity.py)
runs the TypeScript modules in Node. It requires every tiling's boards and
every generation to match Python. It takes its tiling and rule
lists from Python, so a new tiling is covered at once, and a new rule that the
engine should support fails the test until it is added.

## Build The Site

```powershell
npm run build
```

The command delegates to `python -m tools build standalone`, which:

1. exports the bootstrap catalog and the tilings to `output/app-data/`
   (`python -m tools build data` does this step alone)
2. runs `vite build`, which copies `output/app-data/` in as its public folder and
   writes the site to `output/standalone/`
3. writes `.nojekyll` for GitHub Pages project-site hosting
4. records source provenance in `build-manifest.json`

`npm run dev` exports the data only when a Python source it depends on has
changed, then starts Vite. `npm run preview` serves a built site.

The output has no runtime CDN dependency. Do not open `index.html` directly with
a `file://` URL: module loading and fetched JSON require an HTTP origin. Serve
`output/standalone/` with any static HTTP server.

## What The Browser Keeps

| What                        | Where                                  |
| --------------------------- | -------------------------------------- |
| A wall: tilings, seed, rule | The address (run link)                 |
| One painted board           | The address (`share=` link)            |
| Saved runs and tiling sets  | `localStorage`                         |
| Theme and the seen demo     | `localStorage`                         |
| Downloaded tilings          | Memory, for the visit; the HTTP cache  |

Nothing else is kept between visits. Links are the cross-device format.

## Testing

```powershell
npm run build
npm run smoke:standalone
python -m tools test e2e --suite all
```

The smoke check loads the wall and the Lab headless and fails on any page error.
The Playwright harness builds `output/standalone/` when its provenance is stale,
serves it from a local static HTTP server, waits for `window.__appReady`, and on
failure saves the screenshot, page, console, and browser storage. The `site`
suite covers every route from the downloaded tilings, a failed download, and the
5-second cold-start limit.

Bundle-size ceilings live in `tools/standalone_bundle_budget.json` and are
checked by `npm run check:bundle-size:fresh`. Gzip output is deterministic and
its ceilings are deliberately tight, so npm updates can exceed them by a few
bytes. Recalibrate the affected category as described in
[TESTING.md](TESTING.md#local-git-guards); do not treat the margin as feature
headroom.

## CI And Deployment

- the Build Site job builds the site once and passes it on
- the Playwright Browser job runs the smoke check and the browser suite on it
- `pages-build` uploads `output/standalone/` only after the required checks pass
- `pages-deploy` publishes it to GitHub Pages

The expected project-site URL is
[https://grgs.github.io/cellular-automaton-lab/](https://grgs.github.io/cellular-automaton-lab/).
The repository's Pages source must be configured as **GitHub Actions**.

Tagged releases independently rebuild and smoke-test the site before attaching
an archive to the GitHub Release. See
[MAINTENANCE.md](MAINTENANCE.md#public-release-process).

## Change Checklist

When changing what the browser runs:

1. change the rule or export in Python and in the browser together, and keep the
   parity test passing
2. rebuild the site before trusting browser results
3. run the smoke, bundle-size, and Playwright checks
4. update [DESIGN.md](DESIGN.md) only if a durable tradeoff changes; update this
   document for operational changes
