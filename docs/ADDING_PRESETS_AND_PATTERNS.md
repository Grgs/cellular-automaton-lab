# Adding Presets And Patterns

Use this guide when adding built-in seed presets, showcase/demo flows, or changing pattern import/export behavior. These changes are usually lower risk than adding rules or topologies, but they still touch persistence and browser workflows.

## Concepts

- A preset is an in-app seed generator tied to a rule or rule alias.
- A pattern is the portable JSON format exported from the app or imported back into it.
- A featured wall is a whole ready-made run (rule, seed shape, tilings) in the bar's **Wall** menu. See [Add A Featured Wall](#add-a-featured-wall).
- A pattern with `"kaleidoscope": true` runs as part of an endless repeating pattern, without the board's rim. The flag is ignored where the cells do not repeat.
- A pattern with `"endless": true` runs without the board's rim too, but is there only once. Its cells may lie off the board, in units below zero or past the last one, as in `c:-5:30`. The flag is ignored on tilings that never repeat, except Penrose P3, Heptagonal 7-fold, Enneagonal 9-fold, Hendecagonal 11-fold, Socolar 12-fold, Tridecagonal 13-fold, Socolar (hexagon-square-rhomb), Ammann-Beenker, Goodman-Strauss 7-Fold, Harriss 9-Fold, Binary Rhombs, Ammann A2, Ammann A4, Equithirds, Conch, Tuebingen Triangle, Taylor-Socolar, Schlottmann Square-Triangle, Penrose P2 Kite-Dart, Robinson Triangles, Penrose P1, Danzer 7-Fold, and Ammann A3. There a cell off the board is named by its place, as in `h7med:p231828832:p96635103` or, on Ammann-Beenker, `abr:45:n10656854:n31556349`, on Penrose P3 by the grid lines around it, as in `rt:4:34:0_0_n1_n1_0`, or by its steps in several directions on Socolar (hexagon-square-rhomb), as in `sxh:hx:-18:-4:32:28`, and on the last fifteen, as in `binary-rhombs-wide:6:3815:-3287:330:-5639`.
- Pattern payloads use sparse `cells_by_id` maps keyed by stable topology cell ids.

Presets should create useful starting states. Pattern import/export should preserve user state without depending on viewport position or canvas pixels.

## Files To Inspect

- [frontend/presets/registry.ts](../frontend/presets/registry.ts): combines preset registries and aliases.
- [frontend/presets/catalog-square.ts](../frontend/presets/catalog-square.ts): square-grid preset examples.
- [frontend/presets/catalog-hex.ts](../frontend/presets/catalog-hex.ts): hex-grid preset examples.
- [frontend/presets/core.ts](../frontend/presets/core.ts): shared preset helpers and types.
- [frontend/presets.ts](../frontend/presets.ts): public preset listing and seed construction.
- [frontend/pattern-io.ts](../frontend/pattern-io.ts): pattern payload serialization, import, export, filenames, and clipboard helpers.
- [frontend/parsers/pattern.ts](../frontend/parsers/pattern.ts): pattern validation.
- [frontend/compare/compare-opened-pattern.ts](../frontend/compare/compare-opened-pattern.ts): opening a pattern file on the wall.

## Add Or Update A Preset

1. Decide which rule owns the preset.
2. Add the preset to the matching catalog, or create a focused catalog if the existing split no longer fits.
3. Use stable topology cell ids when a preset targets specific cells.
4. Keep dimensions and topology assumptions explicit.
5. Add an alias in [frontend/presets/registry.ts](../frontend/presets/registry.ts) only when an existing rule id intentionally shares presets.
6. If the preset is meant as a first-run demo, update showcase controls or browser tests as needed.

## Small Preset Example

For square-grid binary rules, most small presets can use the shared ASCII helper:

```typescript
import { buildCenteredAsciiSeed } from "./core.js";
import type { PresetBuildContext, PresetRegistry } from "../types/presets.js";

const SQUARE_GEOMETRY = "square";

export const SQUARE_PRESET_REGISTRY: PresetRegistry = Object.freeze({
    conway: Object.freeze([
        // existing Conway presets...
        {
            id: "example-seed",
            label: "Example Seed",
            description: "A compact centered seed used as a documentation example.",
            supportedGeometry: SQUARE_GEOMETRY,
            minWidth: 5,
            minHeight: 5,
            build: ({ width, height }: PresetBuildContext) => buildCenteredAsciiSeed(
                width,
                height,
                [
                    ".OO",
                    "OO.",
                    ".O.",
                ],
                { O: 1 },
            ),
        },
    ]),
});
```

For mixed or aperiodic topologies, avoid canvas coordinates. Use helpers that resolve against topology cells or write a focused helper that documents the topology assumption.

## Add A Featured Wall

Featured walls live in [config/featured-walls.json](../config/featured-walls.json). Each one has a `label`, a `description` (the menu tooltip: what to watch for), a playback `speed`, a `config` in the run-link format, and `claims`.

1. Find a wall worth featuring: play candidates in the browser, and keep one that stays lively and shows one idea at a glance. Four boards suit the wall best.
2. Add it to the JSON. Keep the first entry as it is: it is the landing demo and must match `FEATURED_COMPARE_DEMO` in [frontend/compare/compare-options.ts](../frontend/compare/compare-options.ts).
3. State what it shows in `claims`: the boards in `alive` keep live cells and never repeat through generation `alive_through`; those in `settled`, if any, repeat with a period of at most 2 from `settled_by`; `fronts`, if given, lists how many cells of a board are in state 1 in each generation from the first; those in `cycles`, if any, repeat with exactly the period given from `cycles_by`; and those in `twins`, if any, have the same neighbors as each other and the same live count in every generation, until all die out at `twins_die_at`. Choose claims the wall's description depends on.
4. Run `python -m pytest -q tests/unit/test_seed_filmstrip.py -k Featured`, which checks the claims against the Python engine, and `npm run test:frontend`. Then check that the change keeps the bundle in budget.

Twins, which `python -m tools tilings neighbors` lists, run alike only when the seed lights matching tiles. The ring order starts and turns differently on each tiling, so most seeds do not. Equal live counts through a long, irregular run show that one does.

## Add Or Update Pattern Behavior

1. Keep `format`, `version`, `topology_spec`, `rule`, and `cells_by_id` behavior backward-aware.
2. Validate imported data at parser boundaries rather than spreading loose types through the app.
3. Preserve sparse export: omit zero-state cells from `cells_by_id`.
4. Validate imported cell ids against the reset topology before applying cell states.
5. Update versioned compatibility behavior deliberately if the payload shape changes.

## Small Pattern Example

Pattern payloads are sparse JSON. State `0` cells are omitted:

```json
{
  "format": "cellular-automaton-lab-pattern",
  "version": 5,
  "topology_spec": {
    "tiling_family": "square",
    "geometry_key": "square",
    "adjacency_mode": "edge",
    "sizing_mode": "grid",
    "width": 20,
    "height": 20,
    "patch_depth": 0
  },
  "rule": "conway",
  "cells_by_id": {
    "c:10:9": 1,
    "c:11:10": 1,
    "c:9:11": 1,
    "c:10:11": 1,
    "c:11:11": 1
  }
}
```

If this shape changes, update parser tests, import/export tests, share-link behavior, and any compatibility notes in the same change.

## Tests To Add Or Update

- Update [frontend/presets.test.ts](../frontend/presets.test.ts) for preset listing, aliases, and seed construction.
- Update [frontend/pattern-io.test.ts](../frontend/pattern-io.test.ts) and parser tests for payload shape, validation, filenames, import, and export behavior.
- Update [frontend/compare/compare-opened-pattern.test.ts](../frontend/compare/compare-opened-pattern.test.ts) when opening a pattern on the wall changes.
- Update [tests/e2e/playwright_case_suite.py](../tests/e2e/playwright_case_suite.py) for browser-visible pattern, clipboard, or share flows.

Useful commands:

```powershell
npm run test:frontend -- frontend/presets.test.ts frontend/pattern-io.test.ts frontend/compare/compare-opened-pattern.test.ts
python -m tools test e2e --suite wall
```

## Common Pitfalls

- Do not encode presets in canvas coordinates; use topology cell ids or repo-owned preset helpers.
- Do not make pattern import depend on the current viewport or rendered canvas state.
- Do not loosen pattern parsing to accept arbitrary shapes without normalizing them at the parser boundary.
- Do not silently change the meaning of an existing pattern version.

## Checklist

- Preset ids and labels are stable and scoped to the owning rule or intentional alias.
- Preset builders use topology-aware cells or shared helpers, not viewport or canvas position.
- Pattern changes preserve sparse `cells_by_id` export and validate imports at parser boundaries.
- Version or compatibility behavior is documented when the payload shape changes.
- Frontend unit tests and browser tests cover the visible import/export or showcase flow when it changes.
