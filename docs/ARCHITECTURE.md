# Architecture

`cellular-automaton-lab` is a topology-first cellular automaton app with a
Python simulation core, a Vite-built TypeScript frontend, and two runtime
hosts: Flask over HTTP and Pyodide in a browser worker.

The active Python runtime owns canonical simulation state, rule evaluation,
topology transitions, persistence, and stepping. In server mode it runs in the
Flask process and is scoped by browser session ID. In standalone mode it runs
inside a Pyodide Web Worker and persists through browser storage. The shared
frontend renders snapshots and sends explicit mutations through a host-neutral
`SimulationBackend` contract.

For the reasons behind these boundaries, including why Flask and Pyodide are
separate adapters around one Python core, read [DESIGN.md](DESIGN.md).

## System Overview

```mermaid
flowchart LR
    Browser["Browser"] --> Frontend["TypeScript app"]
    Frontend --> BackendContract["SimulationBackend"]
    BackendContract --> Routes["Flask routes"]
    BackendContract --> Worker["Standalone worker"]
    Routes --> Sessions["SimulationSessionRegistry"]
    Routes --> Commands["ApplicationCommandDispatcher"]
    Worker --> BrowserRuntime["Pyodide browser runtime"]
    BrowserRuntime --> Commands
    Commands --> Targets["Coordinator / service target adapters"]
    Targets --> Coordinator["SimulationCoordinator"]
    Targets --> Service
    Sessions --> Coordinator
    Coordinator --> Runtime["SimulationRuntime"]
    Coordinator --> Persist["Coordinator persistence + restore"]
    Coordinator --> Service["SimulationService"]
    Service --> Planner["Transition planner"]
    Service --> Models["Models + topology"]
    Service --> Engine["Simulation engine"]
    Models --> Catalog["Topology catalog"]
    Service --> Rules["Rule registry"]
```

## Runtime Boundaries

- [app.py](../app.py) starts the Flask app by calling [backend/api.py](../backend/api.py).
- [backend/frontend_assets.py](../backend/frontend_assets.py) resolves Vite output from `static/dist/manifest.json`.
- [config/defaults.json](../config/defaults.json) is the canonical defaults payload. The backend loads it through [backend/defaults.py](../backend/defaults.py), the server injects that payload into bootstrap data, and the frontend imports the same file only as its no-bootstrap fallback.
- [templates/index.html](../templates/index.html) is the thin server wrapper that injects bootstrapped defaults, topology metadata, periodic-face descriptors, server asset links, and the rendered shell markup.
- [frontend/shell/app-shell-body.html](../frontend/shell/app-shell-body.html) is the shared shell source consumed by both Flask and the standalone build.
- [backend/app_shell.py](../backend/app_shell.py) renders the shared shell for the server host and generates the standalone shell document that the standalone build stages into its transient input directory.
- [frontend/server-entry.ts](../frontend/server-entry.ts) is the canonical server host entrypoint.
- [frontend/standalone.ts](../frontend/standalone.ts) is the standalone host entrypoint.
- [frontend/standalone/worker-client.ts](../frontend/standalone/worker-client.ts) adapts worker messages to `SimulationBackend`.
- [frontend/standalone-worker.ts](../frontend/standalone-worker.ts) loads the packaged Pyodide runtime and Python bundle.
- [backend/browser_runtime.py](../backend/browser_runtime.py) exposes the framework-neutral Python command host used inside Pyodide.
- [frontend/app-runtime.ts](../frontend/app-runtime.ts) owns the shared `initApp(...)` / `disposeApp()` lifecycle API.
- [frontend/types/controller-*.d.ts](../frontend/types) split the controller/runtime contracts by concern and re-export them through [frontend/types/controller.d.ts](../frontend/types/controller.d.ts).

Important rules:

- `frontend/` is the only authored frontend source tree.
- `static/dist/` is generated build output.
- `output/standalone/` is generated static-site output.
- Snapshots from the active runtime host are authoritative for topology, rule, speed, running state, generation, cell states, and the monotonic `state_revision` within a live session.
- State polling is compact after bootstrap: the frontend caches the full topology, merges state-only updates only when `topology_revision` matches, and requests one full snapshot after a mismatch. Epoch/revision ordering prevents stale compact or recovery responses from replacing newer state.
- Frontend edits and control changes are explicit mutations. Controls return the next canonical snapshot; cell writes return a revisioned delta that the frontend applies to its cached snapshot or rejects in favor of a full-state resynchronization.
- `state_revision` advances exactly once for each effective observable mutation. It is intentionally ephemeral: persistence omits it and a new or restored runtime begins at revision zero.
- `state_epoch` identifies the runtime lifetime that minted a revision. Every freshly constructed state (initial build, restore, replace) takes a strictly larger epoch within its hosting process — wall-clock microseconds with a same-process monotonic floor — so clients can order snapshots across revision resets while that runtime is live. The epoch is not a persistent cross-process clock and, like the revision, is never persisted.

Maintenance workflows and repo-owned guardrails live in [MAINTENANCE.md](./MAINTENANCE.md).

Current structural priorities live in
[CODE_QUALITY_ROADMAP.md](CODE_QUALITY_ROADMAP.md); they are intentionally not
duplicated here.

## Backend

### HTTP Layer

[backend/web/routes.py](../backend/web/routes.py) is intentionally thin. It owns:

- Flask route wiring
- extension lookup
- response helpers
- application-command selection and response encoding

Request decoding and domain dispatch live in [backend/application_commands](../backend/application_commands). The same dispatcher is used by Flask through a coordinator-backed target and by Pyodide through a service-backed target. HTTP paths and worker paths are transport mappings; semantic identities such as `simulation.reset` and `cells.set_many` are the application contract. The executable Python inventory generates the frontend command and path maps, while registry-keyed API scenarios verify both transports and both Flask route families. Its host-only exclusions and extension workflow are documented in [COMMAND_CONTRACTS.md](./COMMAND_CONTRACTS.md).

Server-mode simulation endpoints are exposed under `/api/sessions/<session_id>/...`. The unscoped `/api/...` simulation endpoints remain as a default-session compatibility shim for local tools and older tests.

Main session API endpoints:

- `GET /api/sessions/<session_id>/state`
- `GET /api/sessions/<session_id>/topology`
- `GET /api/sessions/<session_id>/rules`
- `GET /api/meta`
- `POST /api/compare`
- `POST /api/topology/preview`
- `POST /api/sessions/<session_id>/compare`
- `POST /api/sessions/<session_id>/topology/preview`
- `POST /api/sessions/<session_id>/control/start`
- `POST /api/sessions/<session_id>/control/pause`
- `POST /api/sessions/<session_id>/control/resume`
- `POST /api/sessions/<session_id>/control/step`
- `POST /api/sessions/<session_id>/control/reset`
- `POST /api/sessions/<session_id>/config`
- `POST /api/sessions/<session_id>/cells/toggle`
- `POST /api/sessions/<session_id>/cells/set`
- `POST /api/sessions/<session_id>/cells/set-many`

The three cell-mutation endpoints intentionally return a breaking delta contract instead of a full topology snapshot:

```json
{
  "base_state_revision": 12,
  "state_revision": 13,
  "state_epoch": 1784227571512345,
  "topology_revision": "65617fa767e9",
  "generation": 4,
  "cell_updates": [{ "id": "c:2:3", "state": 1 }]
}
```

Only cells whose final state changed are included. A no-op write has an empty `cell_updates` array and keeps the same revision. Clients apply a delta only when its epoch, base revision, topology revision, and generation match the installed snapshot; every mismatch is resolved by fetching `/state`. Older in-flight refreshes cannot replace a newer installed snapshot: snapshots are ranked by epoch first, then revision, so a restore that resets the revision still outranks stale responses minted before it.

`POST /api/compare` is the one stateless analysis endpoint: it runs a seed-comparison sweep ([backend/simulation/seeding](../backend/simulation/seeding)) and returns the result without touching the canonical simulation snapshot. Requests may set `include_states: true` to include each tiling's topology spec plus sparse begin/end `cells_by_id` maps; the compare-mode UI uses those optional fields to create shareable board links and inline thumbnails. `POST /api/topology/preview` ([backend/simulation/topology_preview.py](../backend/simulation/topology_preview.py)) is a second stateless helper that builds one tiling and returns its cells with per-cell geometry, which the thumbnail renderer draws. Both endpoints are exposed as matching `/api/...` worker commands in the standalone runtime, sharing their request parsers, so compare-mode works identically in server and standalone hosts. The standalone host answers most of these requests in the browser instead; see [standalone-browser-runtime.md](standalone-browser-runtime.md#the-wall-without-python).

### Coordinator And Runtime

[backend/simulation/coordinator.py](../backend/simulation/coordinator.py) is the public backend façade used by startup and the HTTP layer. It now delegates responsibility instead of owning every subsystem directly:

- [backend/simulation/runtime.py](../backend/simulation/runtime.py) runs background stepping.
- [backend/simulation/coordinator_persistence.py](../backend/simulation/coordinator_persistence.py) owns persistence scheduling and state-store save/load behavior.
- [backend/simulation/coordinator_restore.py](../backend/simulation/coordinator_restore.py) owns persisted-state restore flow.
- [backend/simulation/coordinator_mutations.py](../backend/simulation/coordinator_mutations.py) owns immediate vs deferred mutation dispatch.

[backend/simulation/bootstrap.py](../backend/simulation/bootstrap.py) wires the rule registry and simulation session registry into Flask extensions. Each server session lazily creates a coordinator with a session-specific persistent state store under the app instance path.

### Simulation Service

[backend/simulation/service.py](../backend/simulation/service.py) is the synchronous simulation façade. It delegates board mutation and transition work into focused helpers:

- [backend/simulation/service_transitions.py](../backend/simulation/service_transitions.py)
- [backend/simulation/service_cells.py](../backend/simulation/service_cells.py)
- [backend/simulation/service_boards.py](../backend/simulation/service_boards.py)
- [backend/simulation/service_snapshots.py](../backend/simulation/service_snapshots.py)

[backend/simulation/transition_planner.py](../backend/simulation/transition_planner.py) contains the pure planning logic for reset, config, and restore transitions.

### Models, Topology, And Persistence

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
- [backend/simulation/persistence.py](../backend/simulation/persistence.py)
- [backend/simulation/state_restore.py](../backend/simulation/state_restore.py)

Important model rules:

- topology defines stable cell identifiers and neighborhood relationships
- boards store cell state aligned with that topology
- persisted snapshots use sparse `cells_by_id` maps keyed by stable cell IDs
- restore always normalizes external payloads back into backend-owned model objects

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
`decoration_tokens`. The selection inspector exposes them, and the family dead
palette can select colors from kind, slot, family, chirality, or orientation.
The base canvas model therefore supports richer substitution-family state
without requiring a different cell type.

The catalog does not decide how a geometry is built. That implementation dispatch now lives in [backend/simulation/topology_implementation_registry.py](../backend/simulation/topology_implementation_registry.py), which maps each geometry key to a backend `builder_kind`, a frontend-facing `render_kind`, and the concrete builder entrypoint consumed by [backend/simulation/topology_builders.py](../backend/simulation/topology_builders.py).

### Rules

Rules live under [backend/rules](../backend/rules). Each rule provides:

- metadata
- state definitions
- default paint state
- optional randomization weights
- `next_state(ctx)` behavior

All shipped rules share the same rule protocol and are exposed through [backend/rules/__init__.py](../backend/rules/__init__.py) and the registry.

## Frontend

### Controller Stack

The frontend is built around a controller and view composition stack:

- [frontend/server-entry.ts](../frontend/server-entry.ts)
- [frontend/app-runtime.ts](../frontend/app-runtime.ts)
- [frontend/app-controller.ts](../frontend/app-controller.ts)
- [frontend/app-controller-startup.ts](../frontend/app-controller-startup.ts)
- [frontend/app-controller-services.ts](../frontend/app-controller-services.ts)
- [frontend/app-controller-wiring.ts](../frontend/app-controller-wiring.ts)
- [frontend/app-controller-hydration.ts](../frontend/app-controller-hydration.ts)
- [frontend/app-controller-sync.ts](../frontend/app-controller-sync.ts)
- [frontend/app-controller-bootstrap.ts](../frontend/app-controller-bootstrap.ts)

This stack now makes the startup order explicit: service construction, interaction/view wiring, then async hydration and binding. It creates application state, canvas/grid rendering, control actions, session persistence, config sync, and interaction handlers.

### State And Reconciliation

State is split under [frontend/state](../frontend/state):

- simulation and topology state
- sizing and patch-depth state
- overlay and drawer state
- selectors and polling
- snapshot reconciliation

[frontend/simulation-reconciler.ts](../frontend/simulation-reconciler.ts) is the bridge between backend snapshots and frontend state. It applies canonical snapshots, resets transient UI state when needed, and triggers render/polling updates.

### Config Sync

[frontend/config-sync-controller.ts](../frontend/config-sync-controller.ts) is now a thin façade over [frontend/config-sync](../frontend/config-sync):

- state and view-state tracking
- shared config mutation execution
- speed debounce scheduling
- rule sync execution

This layer owns pending and syncing UI state for rule and speed controls and keeps backend-backed config changes serialized.

### Actions

- [frontend/app-actions.ts](../frontend/app-actions.ts) is the top-level action composer.
- [frontend/app-action-groups.ts](../frontend/app-action-groups.ts) splits that composition into simulation/config, pattern/preset/showcase, and editor/UI groups.

Those layers combine:

- [frontend/actions/simulation](../frontend/actions/simulation)
- [frontend/actions/preset-actions.ts](../frontend/actions/preset-actions.ts)
- [frontend/actions/pattern-actions.ts](../frontend/actions/pattern-actions.ts)
- [frontend/actions/showcase-actions.ts](../frontend/actions/showcase-actions.ts)
- [frontend/actions/ui-actions.ts](../frontend/actions/ui-actions.ts)

The simulation action runtime is split further into rule and speed sync, topology selection, patch-depth runtime, and follow-up effects. Reset-all-settings policy lives in [frontend/actions/default-reset.ts](../frontend/actions/default-reset.ts).

Topology selection now has an explicit planning/execution split:

- [frontend/actions/simulation/topology-selection-plan.ts](../frontend/actions/simulation/topology-selection-plan.ts) decides selected patch depth and cell size, computes viewport-sized dimensions for non-patch-depth transitions, builds reset payloads, and detects no-op topology requests.
- [frontend/actions/simulation/topology-selection-runtime.ts](../frontend/actions/simulation/topology-selection-runtime.ts) owns hint/status dismissal, overlay restoration, optimistic local state, reset dispatch, and rollback.

Pattern import follows the same split:

- [frontend/actions/pattern-import-plan.ts](../frontend/actions/pattern-import-plan.ts) decides whether confirmation is required, builds reset requests from parsed patterns, and normalizes imported cell updates.
- [frontend/actions/pattern-import-runtime.ts](../frontend/actions/pattern-import-runtime.ts) parses imported text, runs the reset-then-set-cells transaction, validates returned topology cell ids, and applies post-import UI cleanup.
- [frontend/actions/pattern-actions.ts](../frontend/actions/pattern-actions.ts) remains the thin shell for file/clipboard entrypoints plus export and copy helpers.

### Controls Shell

The control shell is explicitly layered:

- [frontend/controls-model](../frontend/controls-model) builds typed view-models from app state
- [frontend/controls-view.ts](../frontend/controls-view.ts) and [frontend/controls](../frontend/controls) render the control panel in feature sections
- [frontend/controls-bindings.ts](../frontend/controls-bindings.ts) is a thin binding entrypoint over feature-specific binding modules

The binding split is:

- simulation controls
- editor and pattern controls
- chrome and shell click behavior
- disclosure and shortcut wiring

### Interaction And Editor Stack

Canvas editing and pointer behavior are split across:

- [frontend/interactions.ts](../frontend/interactions.ts)
- [frontend/interaction-groups.ts](../frontend/interaction-groups.ts)
- [frontend/interactions](../frontend/interactions)
- [frontend/editor-operations.ts](../frontend/editor-operations.ts)
- [frontend/editor-history.ts](../frontend/editor-history.ts)
- [frontend/mutation-runner.ts](../frontend/mutation-runner.ts)

Important interaction seams:

- pointer and drag lifecycle
- edit policy and overlay dismissal
- command dispatch and serialized mutations
- editor preview generation
- diff-based undo and redo

### Rendering And Geometry

Rendering is centered on:

- [frontend/canvas-view.ts](../frontend/canvas-view.ts)
- [frontend/canvas](../frontend/canvas)
- [frontend/geometry](../frontend/geometry)
- [frontend/geometry-adapters.ts](../frontend/geometry-adapters.ts)
- [frontend/topology-catalog.ts](../frontend/topology-catalog.ts)

The render pipeline handles:

- canvas surface sizing and DPR management
- committed render layers
- preview overlays
- hit testing and cell resolution
- geometry caches and adapter-specific metrics

Regular, mixed periodic, and aperiodic tilings all render through the same topology-aware canvas pipeline.

[frontend/geometry/registry.ts](../frontend/geometry/registry.ts) now builds adapters from bootstrapped topology `render_kind` metadata instead of hand-enumerating every periodic or aperiodic geometry. The current render families are:

- `regular_grid`
- `polygon_periodic`
- `polygon_aperiodic`

### Presets, Patterns, And Session Storage

Preset, pattern, and browser-session behavior lives in:

- [frontend/presets.ts](../frontend/presets.ts)
- [frontend/presets](../frontend/presets)
- [frontend/pattern-io.ts](../frontend/pattern-io.ts)
- [frontend/ui-session.ts](../frontend/ui-session.ts)
- [frontend/ui-session-controller.ts](../frontend/ui-session-controller.ts)
- [frontend/parsers](../frontend/parsers)

Important persistence rule:

- simulation state persistence is backend-owned
- browser UI preferences are versioned frontend session storage

## State Flow

### Server host

1. Flask loads the canonical defaults from `config/defaults.json`, then renders the server wrapper and injects bootstrapped defaults, topology catalog entries, periodic-face descriptors, and the shared shell markup.
2. The frontend builds controller, view, config-sync, session, and interaction layers.
3. The frontend fetches the current backend snapshot.
4. User actions send explicit control or cell-mutation requests.
5. The backend applies the mutation and returns either the next canonical control snapshot or a revisioned cell delta.
6. The frontend validates and applies the response, fetching a full snapshot on any delta mismatch, then re-renders controls and canvas.

### Standalone host

1. The static entrypoint loads `standalone-bootstrap.json` and starts the shared
   frontend controller stack. Its `SimulationBackend` answers comparison-wall
   requests from exported tilings in `wall-data/` when it can, without Python;
   see [standalone-browser-runtime.md](standalone-browser-runtime.md#the-wall-without-python).
2. The first request that needs Python starts the worker, which loads the
   packaged Pyodide runtime and
   `standalone-python-bundle.json`, then initializes
   `backend.browser_runtime`.
3. Frontend requests use API-shaped worker commands instead of HTTP.
4. The worker applies mutations through the shared Python simulation service and
   returns canonical snapshots or revisioned deltas.
5. The frontend follows the same validation, reconciliation, and rendering path
   as server mode.
6. Standalone simulation persistence is written to IndexedDB, with
   `localStorage` as a fallback.

Both flows keep topology construction in Python and preserve one frontend
controller and rendering path. Rule evaluation also stays in Python, except for
the comparison wall on the standalone host.

## Build And Test

### Build

- `npm run build:frontend` builds the Vite app into `static/dist/`
- Flask startup requires `static/dist/manifest.json`
- `npm run dev:frontend` keeps the frontend bundle updated during local development
- `npm run build:frontend:standalone` builds the static site into
  `output/standalone/`, including the pinned Pyodide runtime and application
  Python bundle

### Tests

- frontend unit and module tests run in Vitest against `frontend/`
- pytest collects backend unit, API, and Python integration tests (many test
  classes retain `unittest` style internally)
- browser end-to-end coverage runs through Playwright-based Python tests via the
  repo-owned npm or `python -m tools test e2e` entrypoints

### CI Invariants

CI enforces:

- frontend typecheck passes
- frontend contains no `@ts-nocheck`
- frontend contains no `as unknown as`
- frontend builds and Vitest suites pass
- Python mypy, tiling validation, and unit/API tests pass
- Playwright suite integrity and browser subsets pass
