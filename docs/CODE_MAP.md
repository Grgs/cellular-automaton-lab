# Code Map

This is a runtime-focused map of the app. It is meant to answer two questions quickly:

1. How does the static site get built, and where does the page start?
2. Which files and functions should you follow for a given kind of change?

For the higher-level architecture, see [ARCHITECTURE.md](./ARCHITECTURE.md).
For cleanup priorities and known structural pressure points, see [CODE_QUALITY_ROADMAP.md](./CODE_QUALITY_ROADMAP.md).
For maintenance workflows and repo-owned guardrails, see [MAINTENANCE.md](./MAINTENANCE.md).

## Start Here

The app is a static site. Python runs only at build time: it generates the tilings and exports what the browser reads. Everything the visitor does runs in the browser.

### Build

1. [tools/standalone_build.py](../tools/standalone_build.py)
   `python -m tools build data` writes `output/app-data/`: the bootstrap catalog from [backend/bootstrap_data.py](../backend/bootstrap_data.py) and the tilings from [tools/standalone_wall_data.py](../tools/standalone_wall_data.py). `python -m tools build standalone` then runs `vite build`, which serves `output/app-data/` as its public folder and writes the site to `output/standalone/`.
2. [tools/standalone_wall_data.py](../tools/standalone_wall_data.py)
   One file per tiling and patch depth, with each cell's neighbors, so the browser can step boards without Python.
3. [vite.config.ts](../vite.config.ts)
   Builds the root [index.html](../index.html). `npm run dev` exports the data when it is stale and starts Vite.

### Page startup

1. [index.html](../index.html)
   The header and the wall's root element; the theme script runs before the first paint.
2. [frontend/main.ts](../frontend/main.ts)
   Fetches the bootstrap catalog, creates the wall backend, and calls `initApp(...)`.
3. [frontend/app-runtime.ts](../frontend/app-runtime.ts)
   `initApp(...)` mounts the workspace router and the app menu and marks the app ready; `disposeApp()` tears both down.
4. [frontend/standalone/wall-backend.ts](../frontend/standalone/wall-backend.ts)
   `createWallBackend(dataUrl)`: the `SimulationBackend` the wall calls. It downloads the tilings it needs, builds boards with [wall-boards.ts](../frontend/standalone/wall-boards.ts), runs them with [wall-engine.ts](../frontend/standalone/wall-engine.ts), finds the copies for kaleidoscope drawings with [wall-copies.ts](../frontend/standalone/wall-copies.ts), runs drawings that leave the board with [wall-plane.ts](../frontend/standalone/wall-plane.ts), works out the tiles of a never-repeating tiling anywhere with [wall-grids.ts](../frontend/standalone/wall-grids.ts), [wall-windows.ts](../frontend/standalone/wall-windows.ts), or [wall-splits.ts](../frontend/standalone/wall-splits.ts), and refuses with a message what the export cannot run.

## Frontend Map

### Shared modules

- [frontend/bootstrap-data.ts](../frontend/bootstrap-data.ts)
  `installBootstrapData(...)` and the catalog the page starts from.
- [frontend/topology-catalog.ts](../frontend/topology-catalog.ts)
  Topology definition lookup.
- [frontend/controls/tiling-preview.ts](../frontend/controls/tiling-preview.ts)
  Tiling thumbnails for the board picker.
- [frontend/pattern-io.ts](../frontend/pattern-io.ts) and [frontend/parsers/pattern.ts](../frontend/parsers/pattern.ts)
  Pattern files: build, serialize, read, and validate.
- [frontend/presets.ts](../frontend/presets.ts) and [frontend/presets/registry.ts](../frontend/presets/registry.ts)
  Built-in seed presets by rule.
- [frontend/share-link.ts](../frontend/share-link.ts)
  Encodes and decodes `share=` board links.
- [frontend/theme.ts](../frontend/theme.ts)
  Theme choice and the system-scheme listener.
- [frontend/canvas/geometry-mixed.ts](../frontend/canvas/geometry-mixed.ts) and [frontend/geometry/polygon-spatial-index.ts](../frontend/geometry/polygon-spatial-index.ts)
  Polygon geometry and hit testing for boards.

### Comparison wall

The wall is the landing page. It runs one seed and rule on several tilings and plays every board on one clock. [COMPARISON_WALL.md](COMPARISON_WALL.md) describes its behavior, and [TESTING_CHANGES.md](TESTING_CHANGES.md#if-you-change-the-comparison-wall) lists the invariants to keep.

Routing and shell:

- [frontend/compare/workspace-router.ts](../frontend/compare/workspace-router.ts)
  `mountWorkspaceRouter(...)`: shows the wall (the Lab is the wall with a board enlarged; `#/editor`, the earlier editor's address, opens the Lab), lazy-loads the wall, opens a `share=` board link, and decides whether the first-visit demo autoplays.
- [frontend/compare/compare-route.ts](../frontend/compare/compare-route.ts)
  `resolveShellRoute(...)` and the `focus=` and `share=` hash slots. The single source of truth for which workspace a URL opens.
- [frontend/compare/compare-run-link.ts](../frontend/compare/compare-run-link.ts)
  Encodes and validates `run=v1.…` links.
- [frontend/shell/shell-menu.ts](../frontend/shell/shell-menu.ts)
  App menu and Preferences, including the theme choice.

Wall content and state:

- [frontend/compare/compare-panel.ts](../frontend/compare/compare-panel.ts)
  `mountComparePanel(...)`: the page surface, open/close lifecycle, and layered Escape handling.
- [frontend/compare/compare-panel-content.ts](../frontend/compare/compare-panel-content.ts)
  `createComparePanelContent(...)`: builds and connects setup, boards, paintings, and status. It is by far the largest wall module; put new self-contained behavior in a neighboring module.
- Parts of the wall panel with their own modules in `frontend/compare/`:
  - Setup: [compare-tiling-picker.ts](../frontend/compare/compare-tiling-picker.ts), [compare-tiling-selection.ts](../frontend/compare/compare-tiling-selection.ts), [compare-run-config-form.ts](../frontend/compare/compare-run-config-form.ts), [compare-seed-bits.ts](../frontend/compare/compare-seed-bits.ts), [compare-wire-seed.ts](../frontend/compare/compare-wire-seed.ts), [compare-setup-status.ts](../frontend/compare/compare-setup-status.ts), and [compare-config-tabs.ts](../frontend/compare/compare-config-tabs.ts).
  - Bar: [compare-dock-controls.ts](../frontend/compare/compare-dock-controls.ts) (the More menu and brief messages) and [compare-transport.ts](../frontend/compare/compare-transport.ts).
  - Boards: [board-window.ts](../frontend/compare/board-window.ts) (the part of a patch a board shows), [compare-hero-toolbelt.ts](../frontend/compare/compare-hero-toolbelt.ts), [compare-paint-tools.ts](../frontend/compare/compare-paint-tools.ts) (the enlarged board's toolbar and keys), [compare-board-actions.ts](../frontend/compare/compare-board-actions.ts) (share, copy, paste, import, export), [compare-cell-readout.ts](../frontend/compare/compare-cell-readout.ts), and [compare-history-controls.ts](../frontend/compare/compare-history-controls.ts).
  - Caption: [compare-wall-caption.ts](../frontend/compare/compare-wall-caption.ts), the title, description, rule, and seed above the boards; and [wall-paging.ts](../frontend/compare/wall-paging.ts), which turns to the next wall on a scroll or a swipe or swipe.
  - All tilings: [compare-atlas.ts](../frontend/compare/compare-atlas.ts) (the view) and [atlas-board.ts](../frontend/compare/atlas-board.ts) (one tiling's run and how it ends).
  - Opening patterns: [compare-opened-pattern.ts](../frontend/compare/compare-opened-pattern.ts) fits a link, file, or pasted pattern onto a board of its own size, cropping one too large; [compare-board-patterns.ts](../frontend/compare/compare-board-patterns.ts) supplies ready-made patterns and random fills.
  - Help text: [compare-explainer.ts](../frontend/compare/compare-explainer.ts).
- [frontend/compare/compare-workspace-store.ts](../frontend/compare/compare-workspace-store.ts)
  Immutable wall state. [compare-workspace-subscriptions.ts](../frontend/compare/compare-workspace-subscriptions.ts) updates views from slices of it.
- [frontend/compare/latest-config-scheduler.ts](../frontend/compare/latest-config-scheduler.ts) and [frontend/compare/compare-operation-coordinator.ts](../frontend/compare/compare-operation-coordinator.ts)
  Coalesce rebuilds and stop stale responses from replacing newer results.
- [frontend/compare/compare-wall-history.ts](../frontend/compare/compare-wall-history.ts)
  Undo and redo for adding, removing, and replacing boards, and for applying a painting to all of them.
- [frontend/compare/compare-capacity.ts](../frontend/compare/compare-capacity.ts) and [frontend/compare/compare-limits.ts](../frontend/compare/compare-limits.ts)
  What fits on a wall, by cells, and the input limits mirrored from the backend. The export's index holds each tiling's cell counts, and `countCells` in [wall-engine.ts](../frontend/standalone/wall-engine.ts) reads them.
- [frontend/compare/compare-workspace-layout.ts](../frontend/compare/compare-workspace-layout.ts)
  Setup and Inspector panel widths, collapse state, and narrow-screen drawers.
- [frontend/compare/compare-storage.ts](../frontend/compare/compare-storage.ts) and [frontend/compare/compare-saved-controls.ts](../frontend/compare/compare-saved-controls.ts)
  Saved runs, saved tiling sets, and the demo-seen flag in `localStorage`.
- [frontend/compare/wall-session.ts](../frontend/compare/wall-session.ts)
  The wall a tab showed, in `sessionStorage`, so that a refresh brings it back.
- [frontend/compare/compare-options.ts](../frontend/compare/compare-options.ts)
  Seed shapes, traversals, and the featured demo the landing page plays.
- [frontend/compare/compare-featured-walls.ts](../frontend/compare/compare-featured-walls.ts) and [config/featured-walls.json](../config/featured-walls.json)
  The bar's **Wall** menu of ready-made walls. The first must match the featured demo, which a unit test checks. Each wall states what it shows, and `FeaturedWallTests` in [tests/unit/test_seed_filmstrip.py](../tests/unit/test_seed_filmstrip.py) checks that against the Python engine.

Boards and playback:

- [frontend/compare/compare-filmstrip-view.ts](../frontend/compare/compare-filmstrip-view.ts)
  `createFilmstripView(...)`: board tiles, gallery and enlarged layouts, the pointer strokes that paint boards, and zooming, moving, and inspecting the enlarged one. [board-camera.ts](../frontend/compare/board-camera.ts) keeps its view, [board-pinch.ts](../frontend/compare/board-pinch.ts) follows two fingers on it, [board-limits.ts](../frontend/compare/board-limits.ts) keeps that view on the tiles, and [board-cells.ts](../frontend/compare/board-cells.ts) finds cells under a point and the cells of a line, box, or filled area.
- [frontend/compare/filmstrip-player.ts](../frontend/compare/filmstrip-player.ts) and [frontend/compare/compare-transport.ts](../frontend/compare/compare-transport.ts)
  Shared frame index, and the clock with its playback controls.
- [frontend/compare/board-endless.ts](../frontend/compare/board-endless.ts)
  The plane a board is a part of: which cell is at a point, and which are in a view. `createRepeatingTiling(...)` has one block of cells, repeated; `createTiledTiling(...)` asks a `TileSource` for each tile. [board-plane.ts](../frontend/compare/board-plane.ts) picks between them. [board-endless-canvas.ts](../frontend/compare/board-endless-canvas.ts) shows the view, and when it moves only the part that is new is painted, by [board-endless-painters.ts](../frontend/compare/board-endless-painters.ts).
- [frontend/compare/board-canvas.ts](../frontend/compare/board-canvas.ts)
  Paints a wall board's cells on a canvas, under the SVG that finds and marks them.
- [frontend/compare/compare-thumbnail.ts](../frontend/compare/compare-thumbnail.ts)
  Draws a board as SVG from a topology preview.
- [frontend/compare/compare-seed-pad.ts](../frontend/compare/compare-seed-pad.ts) and [frontend/compare/compare-seed-preview.ts](../frontend/compare/compare-seed-preview.ts)
  Seed drawing pad and the strip showing where the seed lands on each tiling.
- [frontend/compare/compare-wall-painting.ts](../frontend/compare/compare-wall-painting.ts) and [frontend/compare/board-timeline.ts](../frontend/compare/board-timeline.ts)
  Which boards are painted, the stroke in progress, and paint undo; and one board's states over time, stepped in the browser by the rules in [wall-engine.ts](../frontend/standalone/wall-engine.ts).

The wall calls the browser backend through `SimulationBackend` ([frontend/types/backend.d.ts](../frontend/types/backend.d.ts)), so tests can pass a fake one. Styles live in [frontend/compare/compare-panel.css](../frontend/compare/compare-panel.css), which is bundled into the lazy wall chunk; header styles live in [frontend/styles.css](../frontend/styles.css) because they must apply before that chunk loads.

## Backend Map

The backend is the build-time generator and the reference the browser is checked against. Nothing in it runs in the browser.

- [backend/bootstrap_data.py](../backend/bootstrap_data.py)
  `build_bootstrap_payload(...)`: the catalog of rules and tilings the page starts from.
- [backend/contract_validation.py](../backend/contract_validation.py)
  Validation for untrusted values, shared by the export and the Python reference.
- [backend/simulation/engine.py](../backend/simulation/engine.py)
  `SimulationEngine.step_board(...)`: the Python stepper the browser's is checked against.
- [backend/simulation/topology_preview.py](../backend/simulation/topology_preview.py)
  One tiling with per-cell geometry, as the wall export writes it.

### Models and topology

- [backend/simulation/models.py](../backend/simulation/models.py)
  `TopologySpec`, `SimulationConfig`, `RuleSnapshot`, `SimulationSnapshot`, `SimulationStateData`
- [backend/simulation/topology.py](../backend/simulation/topology.py)
  Public compatibility façade for topology types and board builders.
- [backend/simulation/topology_types.py](../backend/simulation/topology_types.py)
  `LatticeCell`, `LatticeTopology`, `SimulationBoard`, regular cell ids, revision hashing.
- [backend/simulation/topology_regular.py](../backend/simulation/topology_regular.py)
  Square, hex, and triangle lattice builders.
- [backend/simulation/topology_specialized.py](../backend/simulation/topology_specialized.py)
  Periodic-face and aperiodic patch conversion helpers.
- [backend/simulation/topology_builders.py](../backend/simulation/topology_builders.py)
  Shared topology assembly and cached `build_topology(...)`.
  Delegates geometry dispatch through the topology implementation registry.
- [backend/simulation/topology_implementation_registry.py](../backend/simulation/topology_implementation_registry.py)
  Internal builder and render dispatch registry.
  Maps each geometry key to a `builder_kind`, `render_kind`, and backend builder entrypoint.
- [backend/simulation/topology_boards.py](../backend/simulation/topology_boards.py)
  `empty_board(...)`, `board_from_states(...)`, `board_from_cells_by_id(...)`
- [backend/simulation/rule_context.py](../backend/simulation/rule_context.py)
  Public compatibility façade for rule-context frames and queries.
- [backend/simulation/rule_context_frames.py](../backend/simulation/rule_context_frames.py)
  `TopologyFrame`, frame cache, and `topology_frame_for(...)`.
- [backend/simulation/rule_context_queries.py](../backend/simulation/rule_context_queries.py)
  `RuleContext`, `NeighborSelection`, `build_rule_contexts_for_board(...)`.

### Topology catalog and generated tilings

- [backend/simulation/topology_catalog.py](../backend/simulation/topology_catalog.py)
  Public topology catalog façade.
- [backend/simulation/topology_catalog_data.py](../backend/simulation/topology_catalog_data.py)
  Static topology definitions.
- [backend/simulation/topology_catalog_types.py](../backend/simulation/topology_catalog_types.py)
  Catalog dataclasses and definition types.
- [backend/simulation/topology_catalog_build.py](../backend/simulation/topology_catalog_build.py)
  Catalog assembly.
- [backend/simulation/topology_catalog_queries.py](../backend/simulation/topology_catalog_queries.py)
  Serialization helpers.
- [backend/simulation/periodic_face_tilings.py](../backend/simulation/periodic_face_tilings.py)
  Periodic mixed-face tiling descriptors and generated cells.
- [backend/simulation/penrose.py](../backend/simulation/penrose.py)
  Penrose patch builder.
- [backend/simulation/aperiodic_prototiles.py](../backend/simulation/aperiodic_prototiles.py)
  Public aperiodic patch facade and Penrose P3 conversion path.
- [backend/simulation/aperiodic_split_loop.py](../backend/simulation/aperiodic_split_loop.py)
  `SplitRule`: from how large tiles split, and a loop of steps back to the same kind of tile, works out what the browser needs to go on past the edge of a board.
- [backend/simulation/aperiodic_exact_similarity.py](../backend/simulation/aperiodic_exact_similarity.py)
  The rule that both Pinwheels share, in exact fractions for the first, and `SimilaritySplits`: the same as `SplitRule` for tiles that lie in ever more directions.
- [backend/simulation/aperiodic_support/](../backend/simulation/aperiodic_support/)
  Shared aperiodic patch package. `types.py` holds the dataclasses and TypedDict records, `geometry.py` the vertex/edge/centroid helpers, `affine.py` the 2D affine math + orientation/chirality tokens, `neighbors.py` the float and exact-Fraction edge-neighbour detection, and `patches.py` the high-level patch constructors. `__init__.py` re-exports everything so legacy `from backend.simulation.aperiodic_support import X` callers work unchanged.
- [backend/simulation/aperiodic_substitution.py](../backend/simulation/aperiodic_substitution.py)
  Reusable substitution-recipe helper for recursive affine expansion, structured substitution nodes, metadata propagation, and deterministic leaf flattening.
- [backend/simulation/aperiodic_registry.py](../backend/simulation/aperiodic_registry.py)
  Registry-backed dispatch for family-specific aperiodic builders and recipe styles.
- [backend/simulation/aperiodic_family_manifest.py](../backend/simulation/aperiodic_family_manifest.py)
  Canonical aperiodic family metadata, picker status, public kinds, implementation status, and promotion blockers.
- [backend/simulation/aperiodic_contracts.py](../backend/simulation/aperiodic_contracts.py)
  Query helpers over the aperiodic implementation contracts.
- [backend/simulation/literature_reference_specs.py](../backend/simulation/literature_reference_specs.py)
  Source-backed reference specs for literature-faithfulness verification of the full topology catalog.
- [backend/simulation/literature_reference_verification.py](../backend/simulation/literature_reference_verification.py)
  Verifier that compares canonical regular, periodic, and aperiodic topology samples against source-backed invariants, and checks the exact-affine Pinwheel path.
- [backend/simulation/aperiodic_golden_triangles.py](../backend/simulation/aperiodic_golden_triangles.py)
  Exact corners and patch records shared by the Penrose P2, Robinson, and Tuebingen families.
- [backend/simulation/aperiodic_penrose_halves.py](../backend/simulation/aperiodic_penrose_halves.py)
  The splitting in halves that Penrose P2 and the Robinson triangles share.
- [backend/simulation/aperiodic_penrose_p2.py](../backend/simulation/aperiodic_penrose_p2.py)
- [backend/simulation/aperiodic_ammann_beenker.py](../backend/simulation/aperiodic_ammann_beenker.py)
- [backend/simulation/aperiodic_spectre.py](../backend/simulation/aperiodic_spectre.py)
- [backend/simulation/aperiodic_taylor_socolar.py](../backend/simulation/aperiodic_taylor_socolar.py)
- [backend/simulation/aperiodic_sphinx.py](../backend/simulation/aperiodic_sphinx.py)
- [backend/simulation/aperiodic_hat.py](../backend/simulation/aperiodic_hat.py)
- [backend/simulation/aperiodic_tuebingen_triangle.py](../backend/simulation/aperiodic_tuebingen_triangle.py)
- [backend/simulation/aperiodic_dodecagonal_square_triangle.py](../backend/simulation/aperiodic_dodecagonal_square_triangle.py)
- [backend/simulation/aperiodic_shield.py](../backend/simulation/aperiodic_shield.py)
- [backend/simulation/aperiodic_pinwheel.py](../backend/simulation/aperiodic_pinwheel.py)
  Representative family-specific aperiodic patch builders. Additional builders
  follow the same `aperiodic_<family>.py` naming convention, including Chair,
  Turtle, L-Tetromino, P-Pentomino, Robinson Triangles, the multigrid families,
  Pinwheel 2:1, and both Socolar presentations. Exact-record helpers are used
  where float edge coincidence is not authoritative; other families emit the
  standard polygon patch format.
- [backend/simulation/aperiodic_rhomb_multigrid.py](../backend/simulation/aperiodic_rhomb_multigrid.py)
  Shared builder behind the N-fold multigrid rhomb tilings.
- [backend/simulation/aperiodic_rep4_polyomino.py](../backend/simulation/aperiodic_rep4_polyomino.py)
  Shared rep-4 substitution behind L-Tetromino and P-Pentomino.

### Rules

- [backend/rules/__init__.py](../backend/rules/__init__.py)
  `RuleRegistry`
- [backend/rules/base.py](../backend/rules/base.py)
  `AutomatonRule`, `CellStateDefinition`
- [backend/rules/life_like.py](../backend/rules/life_like.py)
  Shared binary and kind-aware Life helpers.
- Concrete rules:
  - [backend/rules/conway.py](../backend/rules/conway.py)
  - [backend/rules/highlife.py](../backend/rules/highlife.py)
  - [backend/rules/hexlife.py](../backend/rules/hexlife.py)
  - [backend/rules/trilife.py](../backend/rules/trilife.py)
  - [backend/rules/kagome_life.py](../backend/rules/kagome_life.py)
  - [backend/rules/archlife488.py](../backend/rules/archlife488.py)
  - [backend/rules/archlife_extended.py](../backend/rules/archlife_extended.py)
  - [backend/rules/wireworld.py](../backend/rules/wireworld.py)
  - [backend/rules/whirlpool.py](../backend/rules/whirlpool.py)
  - [backend/rules/penrose_greenberg_hastings.py](../backend/rules/penrose_greenberg_hastings.py)

### Seed comparison

[backend/simulation/seeding](../backend/simulation/seeding) maps one seed onto many topologies so the same rule can be compared across tilings. It is headless and reuses the cached `TopologyFrame`. The browser runs the wall itself; this package is the reference [tests/unit/test_wall_engine_parity.py](../tests/unit/test_wall_engine_parity.py) checks it against.

- [backend/simulation/seeding/traversal.py](../backend/simulation/seeding/traversal.py)
  Canonical cell-id orderings (`bfs_ring_order`, `row_major_order`) plus `paint_bits`. The seed bit-string is walked in traversal order, preserving live-cell count across tilings.
- [backend/simulation/seeding/metrics.py](../backend/simulation/seeding/metrics.py)
  Rule-agnostic measurement: `population`, `hamming` change rate, and end-state `classify` (extinct / still-life / oscillator / unsettled).
- [backend/simulation/seeding/comparison.py](../backend/simulation/seeding/comparison.py)
  `compare_seed(...)` sweeps a seed across geometries, detects cycles, isolates per-tiling errors, flags degenerate seeds, and can optionally return sparse begin/end board states for callers that need reconstructable links. Accepts a `pattern` for shape-mode seeding.
- [backend/simulation/seeding/shapes.py](../backend/simulation/seeding/shapes.py)
  Policy A: a named-pattern library (glider, R-pentomino, …) and `place_pattern(...)`, which centres a recognisable shape on a topology and lights the nearest cell to each point — preserving the 2-D shape across tilings instead of the live-cell count.

## Tests And Tooling

### Tests

- [tests/unit](../tests/unit)
  Backend, topology, export, tooling, and browser-parity unit tests.
- [tests/e2e](../tests/e2e)
  Playwright tests of the built site, served from `output/standalone` by a local static host.

### Tooling

- [tools/cli.py](../tools/cli.py)
  Unified `python -m tools ...` entrypoint. Registers the public command groups and dispatches into task-focused command modules.
- [tools/command_docs.py](../tools/command_docs.py)
  Single source of truth for command metadata, examples, and generated tools documentation.
- [tools/commands/build.py](../tools/commands/build.py)
  Public build group wiring for `standalone`, `data`, and `bundle-size`.
- [tools/standalone_build.py](../tools/standalone_build.py)
  Exports the data, builds the static site, and writes the provenance manifest.
- [tools/standalone_wall_data.py](../tools/standalone_wall_data.py)
  Exports every tiling the browser runs.
- [tools/playwright_runner.py](../tools/playwright_runner.py)
  Public Playwright runner behind `python -m tools test e2e`. Lists suites, refreshes the built site, repairs Linux browser libraries when possible, and spreads Python `unittest` classes over parallel [browser workers](../tests/e2e/playwright_worker.py).
- [tools/smoke_test_standalone.py](../tools/smoke_test_standalone.py)
  Backs `python -m tools browser smoke-standalone`: loads the wall and the Lab headless and fails on startup errors.
- [tools/commands/tilings.py](../tools/commands/tilings.py)
  Public tilings group wiring for validation, verification, reporting, previews, sketching, aperiodic scaffolding, and seed comparison.
- [tools/compare_seed.py](../tools/compare_seed.py)
  Backs `python -m tools tilings compare`: runs a seed under one rule across many tilings and reports population, end-state classification, and the degenerate-seed guard as a table or JSON.
- [tools/validate_tilings.py](../tools/validate_tilings.py)
  Manifest-wide geometric sanity checker for catalog tilings.
- [tools/verify_reference_tilings.py](../tools/verify_reference_tilings.py)
  Literature-faithfulness verifier for the full topology catalog.
- [tools/tools_docs.py](../tools/tools_docs.py)
  Generates and checks `docs/TOOLS.md` from the command registry.
- [tests/e2e/browser_support/artifacts.py](../tests/e2e/browser_support/artifacts.py)
  Saves a failing browser test's screenshot, page, console, and storage.
- [vite.config.ts](../vite.config.ts)
  Frontend build configuration.

## Structural Guidance

This file maps the implementation; it does not own a second refactor backlog.
Use [DESIGN.md](DESIGN.md) for durable boundaries and
[CODE_QUALITY_ROADMAP.md](CODE_QUALITY_ROADMAP.md) for current structural
priorities. When a refactor moves files or call paths, update this map in the
same change.

## If You Want To Change...

- The wall or the Lab:
  Start with [COMPARISON_WALL.md](COMPARISON_WALL.md), [frontend/compare/compare-panel-content.ts](../frontend/compare/compare-panel-content.ts), and the module for the part you are changing above.
- How boards step in the browser:
  Start with [frontend/standalone/wall-engine.ts](../frontend/standalone/wall-engine.ts), and keep [tests/unit/test_wall_engine_parity.py](../tests/unit/test_wall_engine_parity.py) passing against the Python rules.
- What the browser downloads:
  Start with [tools/standalone_wall_data.py](../tools/standalone_wall_data.py) and [frontend/standalone/wall-backend.ts](../frontend/standalone/wall-backend.ts).
- Rule logic:
  Start with [backend/rules/base.py](../backend/rules/base.py) and the concrete rule file under [backend/rules](../backend/rules); the browser's copy is in [wall-engine.ts](../frontend/standalone/wall-engine.ts).
- Topology generation:
  Start with [backend/simulation/topology.py](../backend/simulation/topology.py), [backend/simulation/topology_builders.py](../backend/simulation/topology_builders.py), and [backend/simulation/topology_catalog.py](../backend/simulation/topology_catalog.py)
- The page shell and startup:
  Start with [index.html](../index.html), [frontend/main.ts](../frontend/main.ts), and [frontend/app-runtime.ts](../frontend/app-runtime.ts)
