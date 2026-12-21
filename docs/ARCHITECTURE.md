# Architecture

`cellular-automaton-lab` is a topology-first cellular automaton app, shipped as
a static site. Python generates the tilings at build time and exports them; a
Vite-built TypeScript page runs every board in the browser.

For the reasons behind these boundaries, read [DESIGN.md](DESIGN.md).

## System Overview

```mermaid
flowchart LR
    subgraph Build["Build time (Python)"]
        Catalog["Topology catalog"] --> Builders["Topology builders"]
        Builders --> Export["Wall data export"]
        Rules["Rule registry"] --> Bootstrap["Bootstrap catalog"]
        Catalog --> Bootstrap
    end
    Export --> Files["wall-data/*.json"]
    Bootstrap --> BootFile["standalone-bootstrap.json"]
    subgraph Page["Run time (browser)"]
        Main["main.ts"] --> Router["Workspace router"]
        Router --> Wall["Comparison wall and Lab"]
        Wall --> Backend["Wall backend"]
        Backend --> Engine["Wall engine"]
    end
    Files --> Backend
    BootFile --> Main
```

## Runtime Boundaries

- [tools/standalone_build.py](../tools/standalone_build.py) exports the data into `output/app-data/` and runs `vite build`, which writes the site to `output/standalone/`.
- [config/defaults.json](../config/defaults.json) is the canonical defaults payload. The backend loads it through [backend/defaults.py](../backend/defaults.py) into the bootstrap catalog, and the frontend imports the same file as its fallback.
- [index.html](../index.html) holds the header and the wall's root element, and [frontend/main.ts](../frontend/main.ts) starts the page.
- [frontend/standalone/wall-backend.ts](../frontend/standalone/wall-backend.ts) implements `SimulationBackend` from the exported files.
- [frontend/app-runtime.ts](../frontend/app-runtime.ts) owns the `initApp(...)` / `disposeApp()` lifecycle.

Important rules:

- `frontend/` is the only authored frontend source tree.
- `output/app-data/` and `output/standalone/` are generated.
- The browser never runs Python. A rule or tiling the export does not cover is refused with a message, not sent elsewhere.
- Every board the browser steps must match the Python rules: the parity test is the contract between the two.
- What the visitor makes lives in the address and in `localStorage`: run links, `share=` board links, saved runs, and saved tiling sets.

Maintenance workflows and repo-owned guardrails live in [MAINTENANCE.md](./MAINTENANCE.md).

Current structural priorities live in
[CODE_QUALITY_ROADMAP.md](CODE_QUALITY_ROADMAP.md); they are intentionally not
duplicated here.

## Backend (build time)

### Export

- [backend/bootstrap_data.py](../backend/bootstrap_data.py) builds the catalog the page starts from: rules, tilings, sizing policy, and defaults.
- [tools/standalone_wall_data.py](../tools/standalone_wall_data.py) writes one file per tiling and patch depth, each with its cells, their geometry, and their neighbors, plus an index of rules and tilings. Patch tilings get a file for every depth the sizing policy allows, up to the board cap.
- [backend/simulation/topology_preview.py](../backend/simulation/topology_preview.py) builds one tiling with per-cell geometry, as the export writes it.

### Models And Topology

Core simulation and topology types live in:

- [backend/simulation/models.py](../backend/simulation/models.py)
- [backend/simulation/topology.py](../backend/simulation/topology.py)
- [backend/simulation/topology_types.py](../backend/simulation/topology_types.py)
- [backend/simulation/topology_regular.py](../backend/simulation/topology_regular.py)
- [backend/simulation/topology_specialized.py](../backend/simulation/topology_specialized.py)
- [backend/simulation/topology_builders.py](../backend/simulation/topology_builders.py)
- [backend/simulation/topology_boards.py](../backend/simulation/topology_boards.py)
- [backend/simulation/rule_context.py](../backend/simulation/rule_context.py)
- [backend/simulation/rule_context_frames.py](../backend/simulation/rule_context_frames.py)
- [backend/simulation/rule_context_queries.py](../backend/simulation/rule_context_queries.py)

Important model rules:

- topology defines stable cell identifiers and neighborhood relationships
- boards store cell state aligned with that topology
- patterns and links use sparse `cells_by_id` maps keyed by stable cell IDs

`backend/simulation/topology.py` and `backend/simulation/rule_context.py` now act as compatibility façades. The authored internals are split so topology types, regular builders, specialized builders, cached topology assembly, board helpers, frame construction, and `RuleContext` query behavior can evolve independently without changing broad import sites.

The aperiodic patch path is split similarly. `backend/simulation/aperiodic_prototiles.py` remains the public entrypoint, while shared affine/polygon helpers live in `backend/simulation/aperiodic_support/`, reusable substitution expansion lives in `backend/simulation/aperiodic_substitution.py`, registry dispatch lives in `backend/simulation/aperiodic_registry.py`, and family-specific builders live in focused modules for Penrose P2, Ammann-Beenker, Spectre, Taylor-Socolar, Sphinx, Hat, Turtle, Tuebingen Triangle, Schlottmann Square-Triangle, Shield, and Pinwheel. Taylor-Socolar is implemented as the half-hex factor topology, not as a decorated hex-grid presentation. The substitution helper now carries structured node metadata such as tile family, orientation, chirality, variant, and decoration tokens so new aperiodic families can preserve builder-local state without changing the public API, and `aperiodic_support/` also provides an exact-record path for dense-orientation families such as Pinwheel before final float serialization.

Some families are not built from their own substitution at all but are *deformed* from a sibling. The aperiodic-monotile `Tile(a, b)` continuum (Smith, Myers, Kaplan, Goodman-Strauss 2023) is one combinatorial tiling whose members differ only in their two edge lengths, so a member can be produced exactly from an already-verified sibling by rescaling each edge by its length class and re-integrating positions over the shared-edge graph. `aperiodic_support/continuum.py`'s `edge_scaled_vertex_map` is the reusable engine for that walk; `aperiodic_turtle.py` uses it to build the Turtle (`Tile(sqrt(3), 1)`) from the Hat (`Tile(1, sqrt(3))`), inheriting the Hat's verified metatile substitution, adjacency, and chirality rather than re-deriving them. The walk is only well defined when every closed loop is balanced under the scaling, which holds across the continuum; the helper documents that precondition for any future continuum member that wants the same shortcut.

Geometric validation and literature verification are now separate concerns. `backend/simulation/topology_validation.py` still answers “is this topology internally sane?”, while `backend/simulation/literature_reference_specs.py` and `backend/simulation/literature_reference_verification.py` encode source-backed catalog invariants for regular grids, periodic mixed families, and aperiodic substitution tilings. The verifier checks canonical `3x3` grid samples for regular and periodic families, patch-depth samples for aperiodic families, and exact-affine Pinwheel records where rounded float edges are not authoritative. This lets CI report mathematically meaningful deviations separately from geometric sanity.

### Topology Catalog

[backend/simulation/topology_catalog.py](../backend/simulation/topology_catalog.py) is now a public façade, not the home of all catalog data.

Its internal split is:

- [backend/simulation/topology_catalog_data.py](../backend/simulation/topology_catalog_data.py) for static topology variant and sizing-policy definitions
- [backend/simulation/topology_catalog_types.py](../backend/simulation/topology_catalog_types.py) for catalog definition dataclasses
- [backend/simulation/topology_catalog_build.py](../backend/simulation/topology_catalog_build.py) for catalog construction
- [backend/simulation/topology_catalog_queries.py](../backend/simulation/topology_catalog_queries.py) for serialization helpers

The catalog remains the canonical source of:

- tiling-family and adjacency-mode metadata
- sizing policy and patch-depth behavior
- picker grouping and ordering
- default rule selection
- frontend bootstrapped topology metadata, including `render_kind`

Topology cell payloads may also carry optional metadata fields such as
`tile_family`, `orientation_token`, `chirality_token`, and
`decoration_tokens`. The family dead palette can select colors from kind, slot, family,
chirality, or orientation, so substitution families carry richer state
without a different cell type.

The catalog does not decide how a geometry is built. That implementation dispatch now lives in [backend/simulation/topology_implementation_registry.py](../backend/simulation/topology_implementation_registry.py), which maps each geometry key to a backend `builder_kind`, a frontend-facing `render_kind`, and the concrete builder entrypoint consumed by [backend/simulation/topology_builders.py](../backend/simulation/topology_builders.py).

### Rules

Rules live under [backend/rules](../backend/rules). Each rule provides:

- metadata
- state definitions
- default paint state
- optional randomization weights
- `next_state(ctx)` behavior

All shipped rules share the same rule protocol and are exposed through [backend/rules/__init__.py](../backend/rules/__init__.py) and the registry.

The browser has its own copy of each rule in [frontend/standalone/wall-engine.ts](../frontend/standalone/wall-engine.ts). [tests/unit/test_wall_engine_parity.py](../tests/unit/test_wall_engine_parity.py) runs it in Node and checks it against the Python rules, board by board. Whirlpool and HexWhirlpool have no browser stepper yet, so the wall does not offer them.

### Seed Comparison

[backend/simulation/seeding](../backend/simulation/seeding) runs one seed across many tilings and classifies the outcomes. The browser does the same for the wall's analysis; the Python package is the reference it is checked against and what `python -m tools tilings compare` runs.

## Frontend (run time)

### Startup

[frontend/main.ts](../frontend/main.ts) fetches `standalone-bootstrap.json`, creates the wall backend for `wall-data/`, and calls `initApp(...)`, which mounts [frontend/compare/workspace-router.ts](../frontend/compare/workspace-router.ts) and the app menu. The router reads the address: the bare URL is the wall, `#/lab` is the wall with one board enlarged, and `#/editor`, the earlier editor's address, opens the Lab.

### The Wall

The wall and the Lab are one surface under [frontend/compare](../frontend/compare). [COMPARISON_WALL.md](COMPARISON_WALL.md) describes its behavior, and [CODE_MAP.md](CODE_MAP.md#comparison-wall) maps its modules.

### Wall Backend And Engine

[frontend/standalone/wall-backend.ts](../frontend/standalone/wall-backend.ts) answers the wall's requests: rules, filmstrips, seed comparisons, and board previews. It downloads the index once and each tiling's file when a board first needs it, and keeps what it downloaded. [frontend/standalone/wall-boards.ts](../frontend/standalone/wall-boards.ts) places seeds on boards, and [frontend/standalone/wall-engine.ts](../frontend/standalone/wall-engine.ts) steps them. [standalone-browser-runtime.md](standalone-browser-runtime.md) describes the export format and its limits.

## Build And Test

### Build

- `npm run build` exports the data and builds the site into `output/standalone/`.
- `npm run dev` exports the data when a Python source it depends on has changed, then starts Vite.
- `python -m tools build data` exports the data alone; `npm run build:frontend` runs Vite alone.

### Tests

- Vitest runs the frontend unit and module tests against `frontend/`.
- pytest runs the backend, export, tooling, and parity tests.
- Playwright tests in Python drive the built site through `python -m tools test e2e`.

### CI Invariants

CI enforces:

- frontend typecheck passes
- frontend contains no `@ts-nocheck`
- frontend contains no `as unknown as`
- the site builds within its size budget, and Vitest suites pass
- Python mypy, tiling validation, verification, and unit tests pass
- Playwright suite integrity and the browser suite pass
