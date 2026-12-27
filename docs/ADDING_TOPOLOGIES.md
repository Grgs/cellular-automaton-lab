# Adding Topologies

Use this guide when adding a new tiling family, topology mode, or topology generator. Topology changes are higher risk than rule changes because they affect simulation state, persistence, rendering, tests, and the standalone bootstrap payload.

For system context, start with [ARCHITECTURE.md](ARCHITECTURE.md), [CODE_MAP.md](CODE_MAP.md), and [TESTING_TILINGS.md](TESTING_TILINGS.md).

## Vocabulary

- **Tiling family**: the public picker identity, such as `penrose-p1` or `sphinx`.
- **Topology mode**: a user-visible option within a family. A mode can be an adjacency choice, construction choice, seed choice, or another family-specific variant.
- **Implementation geometry**: the internal geometry key that actually renders or builds cells for a mode.
- **`adjacency_mode`**: the persisted/API field name for topology modes. Keep it for compatibility, but do not describe every mode as adjacency in UI or docs unless it really changes adjacency.

## Is the tiling a good candidate?

Settle these before writing code:

- **Is the exact construction available?** You need coordinates, a substitution
  with child placements, or reference code. If the rule exists only as a
  diagram, do not guess it. `dodecagonal-square-triangle` was recovered from a
  figure only because a published patch was available to check every tile
  against; see [its contract](contracts/dodecagonal-square-triangle-generator/README.md).
- **Does it change the neighbor graph?** Cellular automata only see adjacency,
  so a tiling whose graph matches an existing one adds a new shape but no new
  behavior.
- **Is it the same tiling, not a relative?** Different constructions can give
  different prototiles. Label the one you ship precisely, as with
  "Socolar 12-fold (rhombs)".
- **Can it be derived from a family already verified here?** `turtle-monotile`
  is an exact deformation of the Hat and was far safer than a new port.

Build a small patch and compare it with an independent published reference
before wiring the catalog. Fixtures and signatures generated from your own
builder cannot prove it correct.

## Fast path: periodic face tilings

Start from an authoritative SVG or literature reference. The periodic tooling separates geometric interpretation from mechanical catalog wiring:

```powershell
python -m tools tilings inspect-svg output/reference.svg --sketch-output output/candidate.py
python -m tools tilings sketch output/candidate.py --patch-size 4 --svg output/candidate.svg
python -m tools tilings add-periodic output/candidate.py `
    --source-url https://example.org/reference.svg `
    --picker-order 250 `
    --dry-run
python -m tools tilings add-periodic output/candidate.py `
    --source-url https://example.org/reference.svg `
    --picker-order 250
```

`inspect-svg` classifies visible straight-sided polygons and reports candidate translations, but its generated sketch is only a starter. Confirm the exact numbered/catalog variant and reduce the sample to a correct unit cell yourself. `sketch` then validates overlaps, T-junctions, edge matching, vertex configurations, and board proportions.

`add-periodic` refuses any sketch that `sketch` reports as `INVALID`. For a tiling whose corners meet the sides of other tiles, such as `type-15-pentagonal`, set `NEIGHBOR_MODE = "segment-overlap"` in the sketch. It then counts as valid when no tiles overlap and their areas add up to the repeating unit, since that leaves no room for a gap. Without that setting, every such corner is an error.

`add-periodic` installs the validated sketch, geometry descriptor, authoritative per-tiling catalog metadata, and reference spec in one rollback-safe operation. It then regenerates the server catalog aggregate, dead-state palette, picker previews, standalone bootstrap fixture, and bundle-budget headroom. Use `--palette kind=token` when a face kind has no suitable default, or `--palette kind:a=token` to color the slots of that kind that start with `a`, and `--check` to detect drift later.

After rebasing or resolving additive catalog conflicts, use the idempotent reconciliation paths:

```powershell
python -m tools tilings add-periodic tools/sketch_examples/example.py `
    --source-url https://example.org/reference.svg `
    --picker-order 250 `
    --reconcile
python -m tools tilings regenerate-catalog
python -m tools tilings regenerate-catalog --check
```

`add-periodic --reconcile` upserts an existing tiling, including installations where the descriptor was written before its metadata. `regenerate-catalog` requires a matching descriptor, metadata file, and reference spec for every periodic tiling, then rebuilds the complete periodic server aggregate, dead palettes, picker previews, standalone bootstrap metadata, and bootstrap bundle-budget headroom. It preserves handwritten reference specs and specialized verification additions.

## Fast path: aperiodic substitution families

If the new family is an aperiodic substitution tiling (the most common case for new entries), `python -m tools tilings scaffold-aperiodic` automates the mechanical wiring. It creates the generator skeleton, reference-spec stub, and test skeleton, and inserts the manifest / registry / topology / reference-spec-init entries. The placeholder substitution is structurally valid (loads end-to-end) so you can confirm wiring before implementing the real geometry.

```powershell
python -m tools tilings scaffold-aperiodic \
    --family-id widget-monotile \
    --label "Widget Monotile" \
    --kind widget \
    --source-url https://tilings.math.uni-bielefeld.de/substitution/widget/
```

After scaffolding, follow the printed checklist:

1. Implement the real substitution geometry in the generated `backend/simulation/aperiodic_<family>.py`.
2. Fill in the depth expectations in the generated `backend/simulation/reference_specs/aperiodic/<family>.py`.
3. Add a dead-palette entry under `frontend/canvas/family-dead-palette-manifest.json`.
4. Regenerate the picker thumbnail, canonical fixtures, frontend topology fixtures, and bootstrap data using the tool invocations printed by the scaffold.

### Choosing an aperiodic generator framework

The scaffold wires the catalog the same way for every family, but the *generator* is yours to write, and the repo has three distinct frameworks. Pick the one that matches the family before you start, because the default generated skeleton only fits the first:

- **Exact triangle similarity** — [`aperiodic_exact_similarity.py`](../backend/simulation/aperiodic_exact_similarity.py)'s `ExactSimilaritySubstitution`. Use it when the prototiles are triangles that subdivide into scaled copies of themselves with an exact similarity ratio. Give the corners as `Fraction` where they can be, or as floats, as `pinwheel-2-1` does. Examples: `pinwheel`, `pinwheel-2-1`. **This is what the default scaffold skeleton targets.**
- **Affine label substitution** — [`aperiodic_substitution.py`](../backend/simulation/aperiodic_substitution.py)'s `build_substitution_patch` / `SubstitutionChild`. Use it when the family is a set of labelled prototiles placed by per-child affine transforms (the supertile-of-labels model). Examples: `spectre`, `sphinx`.
- **Bespoke patch builder** — emit `PatchRecord`s yourself and call `patch_from_records` / `patch_from_exact_records` / `patch_from_cells` from [`aperiodic_support`](../backend/simulation/aperiodic_support/__init__.py). Use it when the family does not fit the two frameworks above — a hand-rolled metatile inflation, a de Bruijn/multigrid crop, an image-derived patch, or a deformation of another tiling. Examples: `hat-monotile`, `turtle-monotile`, `ammann-beenker`, `chair`, `robinson-triangles`, `shield`, `penrose-p2-kite-dart`.

For the second and third frameworks, pass `--wiring-only` to the scaffold. That writes a framework-neutral generator stub (a single triangle through `patch_from_records` that loads end-to-end) plus all the catalog/registry wiring, and skips the triangle-substitution test skeleton so you can write a test that matches your generator:

```powershell
python -m tools tilings scaffold-aperiodic `
    --family-id widget-monotile `
    --label "Widget Monotile" `
    --kind widget `
    --wiring-only
```

Notes for the bespoke builders:

- **Multigrid, odd symmetry:** use one line family per fold. Declare the tiling as a `RhombMultigridTiling`, which passes a finer `nudge_epsilon` than the `1e-3` default of `build_multigrid_cells`; the default leaves gaps and overlaps in dense stars and in large patches.
- **Multigrid, even symmetry:** use half as many line directions as folds (six for 12-fold). Using all of them pairs antiparallel families and produces stray octagons and overlaps.
- **Rep-tiles:** derive each child transform from the transformed polygon, not from integer cell labels. Reflections and rotations shift a cell's lower-left corner, so a label-based solution can look right at depth 0 and overlap at depth 1. Always test depth 1 or deeper.

The scaffold runs `ruff` over the Python it generates, so the new files are import-sorted and formatted before you start editing.

The rest of this document is the manual reference. Use it for regular grids, non-substitution aperiodic families, or when you need to understand what the automation is doing.

### Letting Endless go on past the edge

**Endless** needs three things anywhere on the plane: the tiles in a view, the neighbors of a tile, and a name for each tile that never changes, for links and refreshes. The board has to be a part of that plane, so that drawings on it still fit. The endless view asks a `TileSource` ([wall-plane.ts](../frontend/standalone/wall-plane.ts)) for them.

Where large tiles split into smaller ones, describe the rule as a `SplitRule` ([aperiodic_split_loop.py](../backend/simulation/aperiodic_split_loop.py)), or as `SimilaritySplits` ([aperiodic_exact_similarity.py](../backend/simulation/aperiodic_exact_similarity.py)) if tiles lie in ever more directions. Then find its loop: the steps that lead from the board's large tile to a piece of the same kind. Try the pieces one after another, then pieces of pieces. A loop is right when the tiles above the board hold all of it and reach past it on every side. A board of two large tiles can only have one if the two also lie like that in the tiling itself. Add the rule to `SPLIT_LOOPS` in [standalone_wall_data.py](../tools/standalone_wall_data.py), and [test_split_loops.py](../tests/unit/test_split_loops.py) checks it against larger patches. Older tilings have their own `describe_splits` for the same data.

If tiles of ever more sizes come up, check the rule against its source again. Pinwheel 2-1 seemed impossible for that reason, and its rule was wrong.

## Decide The Topology Type

Choose the smallest existing model that fits the family:

- `regular_grid`: square, hex, and triangle-style coordinate grids.
- `periodic_face`: repeated mixed tiling descriptors with polygon faces.
- `substitution_patch`: finite aperiodic or patch-depth-driven families.
- `hyperbolic_disk`: regular hyperbolic tilings, drawn as a disk and sized by rings, which take the place of patch depth.

If the family is approximate, finite-sample-only, visually provisional, or intentionally not literature-canonical, document that in [TILING_KNOWN_DEVIATIONS.md](TILING_KNOWN_DEVIATIONS.md).

## Files To Inspect

- [backend/simulation/topology_family_manifest.py](../backend/simulation/topology_family_manifest.py): regular/aperiodic families plus the loader for generated periodic metadata.
- [backend/simulation/topology_catalog_data.py](../backend/simulation/topology_catalog_data.py): catalog projections and exported constants consumed by runtime code.
- [backend/simulation/topology_catalog.py](../backend/simulation/topology_catalog.py): public re-export surface; add any new geometry constant to both `__all__` and the import list here.
- [backend/simulation/topology_implementation_registry.py](../backend/simulation/topology_implementation_registry.py): builder kind and render kind dispatch. Periodic descriptors are discovered automatically.
- [backend/simulation/topology_regular.py](../backend/simulation/topology_regular.py): regular grid cell builders.
- [backend/simulation/periodic_face_tilings.py](../backend/simulation/periodic_face_tilings.py): descriptor-backed periodic builder and automatic descriptor discovery.
- [backend/simulation/data/periodic_face_patterns/](../backend/simulation/data/periodic_face_patterns/): one geometry-only face template descriptor per `periodic_face` tiling, named `<geometry-key>.json`.
- [backend/simulation/data/periodic_face_catalog/](../backend/simulation/data/periodic_face_catalog/): authoritative per-tiling labels, picker order, sizing, rules, citations, palettes, and picker previews. The generated sibling `periodic_face_catalog.json` is what the build reads.
- [backend/simulation/aperiodic_registry.py](../backend/simulation/aperiodic_registry.py): aperiodic family dispatch.
- [backend/simulation/hyperbolic_tilings.py](../backend/simulation/hyperbolic_tilings.py): exact builder for regular hyperbolic tilings; `HYPERBOLIC_TILINGS` in the family manifest lists them.
- [backend/simulation/aperiodic_support/](../backend/simulation/aperiodic_support/): shared affine, polygon, and patch helpers (split across `affine.py`, `geometry.py`, `neighbors.py`, `patches.py`, and `types.py`).
- [backend/simulation/reference_specs/](../backend/simulation/reference_specs/): reference family specs: `regular.py` plus one module per family under `periodic/` (discovered automatically) and `aperiodic/` (registered in its `__init__.py`). Add a `ReferenceFamilySpec` here for any tiling with a literature-verifiable cell count, degree histogram, or adjacency signature.
- [frontend/controls/tiling-preview-data.ts](../frontend/controls/tiling-preview-data.ts): pre-computed polygon thumbnail data for the tiling picker. Without an entry here the tiling falls back to a generic square preview. The module is loaded lazily by [tiling-preview.ts](../frontend/controls/tiling-preview.ts) (dynamic `import()`), so it ships as its own `tiling-preview-data-*.js` async chunk with a dedicated `tiling-preview` bundle-budget category — adding a tiling grows that chunk, not the `app-runtime` runtime bundle.
- [tools/standalone_wall_data.py](../tools/standalone_wall_data.py): exports the tiling for the browser. A periodic tiling's adjacency must repeat, or the export fails.
- [frontend/compare/compare-thumbnail.ts](../frontend/compare/compare-thumbnail.ts): draws every board from the exported polygons.

## Add A Topology

1. Add or choose the family id.
   - Keep ids stable, lowercase, and kebab-case.
   - Treat ids as persistence and pattern-file surface once released. If a duplicate has to go, list it in [frontend/merged-tilings.ts](../frontend/merged-tilings.ts), so links, saved walls, and patterns that name it open the one that was kept. If only the names of cells have to change, translate the former ones there too, as for `taylor-socolar`.
   - Add search words in [frontend/compare/tiling-search-words.ts](../frontend/compare/tiling-search-words.ts): the shapes of its tiles, and other names people know it by. The shapes in a label such as `#15 (3⁶; 3³.4²)` are read from its numbers.
2. For a periodic face tiling, add catalog metadata in [backend/simulation/data/periodic_face_catalog/<geometry-key>.json](../backend/simulation/data/periodic_face_catalog/).
   - Set the label, picker order, default rule, sizing policy, source URLs, palette, and exact picker preview beside the descriptor.
   - Keep the label short enough for the tiling picker, which shows about 15 characters. A label that starts with `#` is a 2-uniform tiling's published number, as in `#15 (3⁶; 3³.4²)`; tiling search relies on that to find it under "2-uniform". In the same way, `3u #4 (3⁶; 3².6²; 6³)` is found under "3-uniform".
   - Run `python -m tools tilings regenerate-catalog`; do not edit the generated aggregate or central manifest.
3. Wire the implementation in [backend/simulation/topology_implementation_registry.py](../backend/simulation/topology_implementation_registry.py) only for a new builder class.
   - Pick `builder_kind`.
   - Pick `render_kind`.
   - Add the geometry to the matching implementation group or provide a focused builder wrapper.
4. Implement the backend builder.
   - Regular grids belong near [backend/simulation/topology_regular.py](../backend/simulation/topology_regular.py).
   - Periodic mixed tilings: add [backend/simulation/data/periodic_face_patterns/<geometry-key>.json](../backend/simulation/data/periodic_face_patterns/) with the face template vertices, unit cell dimensions (`unit_width`, `unit_height`), renderer `min_dimension`, slot vocabulary, and bounding extents. The filename must match the descriptor's `geometry` value. Descriptor presence automatically registers the periodic implementation.
   - Before hand-editing the JSON descriptor, **sketch the candidate faces in a Python file and run them through [tools/sketch_tiling.py](../tools/sketch_tiling.py)** to catch overlaps, T-junctions, unmatched edges, and per-vertex angle-sum mistakes before any of the manifest/registry wiring is in place. Pass `--json backend/simulation/data/periodic_face_patterns/<geometry-key>.json` to write the descriptor directly to its final location. See the example under [tools/sketch_examples/](../tools/sketch_examples/) for the input format.
   - Run `python -m tools tilings neighbors path/to/sketch.py` before installing. It says whether an installed tiling already has the same neighbors, in which case every rule that counts neighbors treats the two as one tiling and only the shapes are new. If you add it anyway, list the pair in [tests/unit/test_periodic_neighbor_maps.py](../tests/unit/test_periodic_neighbor_maps.py). The check says nothing about whether the shapes are right.
   - Aperiodic families usually get a focused `backend/simulation/aperiodic_*.py` module plus registry wiring.
5. Preserve topology contracts.
   - Cell ids must be deterministic and stable for the same topology spec.
   - Neighbor ids must refer to existing cells.
   - Cell geometry should be overlap-free unless a documented exception exists.
   - Patch-depth families should have explicit caps and sizing behavior.
6. Confirm it in the browser.
   - The wall draws the exported polygons as they are; nothing in the frontend is specific to a family.
   - Run `python -m pytest -q tests/unit/test_wall_engine_parity.py`, which exports the tiling and checks the browser's boards against Python's, then look at it on the wall.
7. Add a picker thumbnail.
   - For an aperiodic family, run `python -m tools tilings preview --aperiodic --geometry <key> --write` to update [frontend/controls/tiling-preview-data.ts](../frontend/controls/tiling-preview-data.ts).
   - For a periodic family, `add-periodic` already generated `preview_data` in the catalog metadata. To change it, edit that field and run `regenerate-catalog`; a direct `--write` to the TypeScript file is overwritten by the next regeneration. `python -m tools tilings preview --geometry <key>` prints a fresh value. The tool centers the viewbox on the highest-degree vertex, tiles enough unit cells to fill the `0 0 120 72` viewbox, and auto-detects the number of fill indices from the face kinds.
   - `--check` compares the stored thumbnail with generator output. It suits a thumbnail you just generated, but several older or hand-tuned ones, such as `kisrhombille` and `chair`, report as stale. CI does not enforce it. Look at the picker before replacing one of those.
   - Fill indices 0–3 map to the four picker swatch colors; use `--fill-count 1` to override the auto-detection for tilings where a single color is preferred regardless of face kind count.
   - Without this entry the picker shows a generic square fallback.
8. Add reference, invariant, and known-deviation documentation as needed.
   - Add a `ReferenceFamilySpec` to the appropriate file under [backend/simulation/reference_specs/](../backend/simulation/reference_specs/) (`regular.py`, `periodic/<family>.py`, or `aperiodic/<family>.py`). Include cell counts, degree histograms, adjacency pairs, and an SHA-prefix signature derived from `verify_reference_tilings.py`.
   - If the tiling is the dual of an existing one, add `expected_dual_geometry` to both the primal and dual `PeriodicDescriptorExpectation` entries to keep the duality relationship machine-checked.

## Automatic Coverage

Registering a topology opts it into the checks below. Do not create a per-tiling copy of these tests. Add focused tests only for behavior or mathematical invariants unique to the new family.

| Inherited check | Coverage | Command or test |
| --- | --- | --- |
| Descriptor and registry synchronization | Every periodic descriptor has one registered geometry and no orphaned file | `tests/unit/test_periodic_face_tilings.py` |
| Implementation dispatch | Every supported geometry resolves without the square fallback | `tests/unit/test_topology_implementation_registry.py` |
| Geometry and graph validity | Every mixed and aperiodic catalog geometry is checked for topology structure, adjacency, holes, and edge multiplicity | `python -m tools tilings validate` |
| Grid-size variation | Periodic geometries are sampled across widths and heights from 1 through 3 | `tests/unit/test_hypothesis_topology_properties.py` |
| Reference coverage | Every catalog geometry requires a reference spec and passes its declared signatures and invariants | `python -m tools tilings verify` |
| Picker preview coverage | Every non-regular picker entry has a thumbnail and no orphaned thumbnail remains | `tests/unit/test_tiling_preview_coverage.py` |
| Browser parity | Every catalog tiling is exported, and the browser's boards match Python's for every rule | `tests/unit/test_wall_engine_parity.py` |
| Bootstrap freshness | The generated bootstrap catalog remains derived from backend manifests | `python -m tools repo generated-check` |

The periodic installer wires a geometry into these catalog-driven surfaces and generates only tiling-specific artifacts, such as its descriptor and reference expectations. It generates the initial `preview_data` value from the descriptor; later catalog regeneration preserves that local value so intentional hand-tuning remains stable. It does not generate generic test files.

## Small Example

For a periodic mixed tiling that can use the existing polygon renderer, use `tilings add-periodic` to generate the sketch, descriptor, reference expectations, and metadata source together. The metadata file owns the catalog and palette fields:

```json
{
  "geometry": "example-mixed",
  "label": "Example Mixed",
  "picker_group": "Periodic Mixed",
  "picker_order": 410,
  "family": "mixed",
  "viewport_sync_mode": "backend-sync",
  "sizing_policy": {"control": "cell_size", "default": 12, "min": 8, "max": 24},
  "default_rule": "conway",
  "minimum_grid_dimension": 1,
  "source_urls": ["https://example.org/reference.svg"],
  "palette": null,
  "preview_data": "0:12,4 24,4 24,16 12,16"
}
```

Also export the new constant through [backend/simulation/topology_catalog_data.py](../backend/simulation/topology_catalog_data.py) and [backend/simulation/topology_catalog.py](../backend/simulation/topology_catalog.py) (both `__all__` and the import list) if runtime modules need to import it from the catalog surface.

The actual face template descriptor belongs in its own file under [backend/simulation/data/periodic_face_patterns/](../backend/simulation/data/periodic_face_patterns/) — not in `periodic_face_tilings.py`. Descriptor files are discovered automatically. The JSON descriptor should include enough geometry (vertex coordinates, `unit_width`, `unit_height`, slot vocabulary) for deterministic cell ids, neighbors, and polygon rendering.

If a topology cannot be represented by an existing builder kind and `render_kind`, add the smallest new builder or adapter path that preserves the same payload contracts.

## Changing Dead-Cell Colors

Periodic dead-cell colors come from `palette` in
`backend/simulation/data/periodic_face_catalog/<geometry-key>.json`. The palette
manifest, picker thumbnail, and bootstrap fixture are generated from it,
but the thumbnail takes two passes because regeneration preserves `preview_data`:

1. Edit `palette`, then run `python -m tools tilings regenerate-catalog`.
2. Run `python -m tools tilings preview --geometry <key>` and copy the printed value
   into `preview_data`. If the existing outline was hand-tuned, keep it and change only
   the tone names. Run `regenerate-catalog` again.
3. Run `python -m tools repo generated-check`.

Aperiodic families are edited directly in
`frontend/canvas/family-dead-palette-manifest.json`; refresh their thumbnail with
`python -m tools tilings preview --aperiodic --geometry <key> --write`.

The palette colors the picker thumbnails. Wall boards shade dead cells by cell
kind on their own, in `frontend/compare/compare-thumbnail.ts`.
`tests/unit/test_tiling_preview_coverage.py` pins specific tones, and the
thumbnails ship in their own chunk, so also run `npm run check:bundle-size:fresh`.

## Tests To Add Or Update

- Add or update topology unit tests in [tests/unit](../tests/unit), especially `test_topology_validation.py`, `test_topology_implementation_registry.py`, and family-contract tests.
- Keep [tests/unit/test_wall_engine_parity.py](../tests/unit/test_wall_engine_parity.py) passing; it covers the new tiling with no change.
- Add Playwright coverage only for behavior unique to the family that the browser must show.
- Add or update reference verifier coverage when the family has source-backed invariants.
- Add known-deviation docs when the implementation is intentionally weaker than the strongest target model.

Useful commands:

```powershell
# Print or check a periodic picker thumbnail
python -m tools tilings preview --geometry <key>
python -m tools tilings preview --geometry <key> --check
python -m tools tilings preview --list

python -m tools tilings validate
python -m tools tilings verify
npm run fixtures:reference:check
python -m pytest -q tests/unit/test_topology_validation.py
python -m pytest -q tests/unit/test_periodic_face_tilings.py
python -m pytest -q tests/unit/test_tiling_preview_coverage.py
python -m pytest -q tests/unit/test_wall_engine_parity.py
python -m tools test e2e --suite site
```

## Periodic Face Tilings With Skewed Or Non-Edge-To-Edge Lattices

The descriptor's lattice is `(unit_width, 0)` along x and a second basis vector along y. Two ways to express the second basis:

- **`row_offset_x`** (default semantic) - only odd rows shift by `row_offset_x`. The lattice is a 2-row brick stack. Used by `cairo-pentagonal`, `trihexagonal-3-6-3-6`, and any tiling where `row_offset_x == unit_width / 2` (so the cumulative shift modulo `unit_width` is zero after 2 rows).

- **`lattice_skew_x`** (set to opt in) - every row shifts cumulatively by `k * lattice_skew_x`. The lattice is a genuine skewed parallelogram. Used by `stein-14-pentagonal`. Mutually exclusive with `row_offset_x` at descriptor level (set one or the other; never both).

When choosing the rotation: orient the tiling so one basis vector becomes horizontal (`(unit_width, 0)`). The other vector becomes `(lattice_skew_x, unit_height)`. The sign of `lattice_skew_x` follows the direction of the rotated vector (negative means rows shift leftward as y grows). The unit cell's vertices DO NOT need to fit inside a rectangle - they form a parallelogram, and `min_x`/`max_x` should describe the actual tile extent (which may exceed `unit_width`).

**Non-edge-to-edge tilings** (T-junctions where one tile's vertex sits on the midpoint of another tile's edge): the periodic-face neighbor builder detects T-junction adjacency automatically since the post-Stein-14 fix. No descriptor flag is needed for that. But if the tiling combines T-junctions with **irrational coordinates** (pentagon types 10, 11, 13, 14, and 15), the topology validator's strict `1e-7` overlap tolerance can flag spurious overlaps from float-precision drift between the stored vertex and the geometric midpoint. Add the geometry id to `_NON_EDGE_TO_EDGE_IRRATIONAL_GEOMETRIES` in `backend/simulation/topology_validation.py` to opt into a looser `1e-3` tolerance, and note the looser tolerance in `docs/TILING_KNOWN_DEVIATIONS.md`.

## Common Pitfalls

- Do not add catalog metadata without a builder and render path.
- Do not add a backend builder that emits unstable cell ids; sparse persistence and pattern import depend on ids.
- Do not silently accept mathematical shortcuts. If a family is finite-sample, approximate, or decorated rather than canonical, document that boundary.
- Adding a family breaks tests that hard-code a catalog count or list. Derive the expectation from the manifest rather than bumping the number.
- Do not refresh generated fixtures by hand. Use the repo-owned regeneration tools and review the resulting diff.
- Do not forget the picker thumbnail. Without an entry in `tiling-preview-data.ts` the tiling silently falls back to a generic square preview in the picker menu.
- For periodic face tilings, geometry belongs in `periodic_face_patterns/<geometry-key>.json` and catalog metadata belongs in `periodic_face_catalog/<geometry-key>.json`. Regeneration rejects missing or orphaned source files.
- Do not set both `row_offset_x` and `lattice_skew_x` in the same descriptor; they describe mutually exclusive lattice semantics. See the "Periodic Face Tilings With Skewed Or Non-Edge-To-Edge Lattices" section above.
- For Laves (dual) tilings, cross-link the primal tiling's reference spec with `expected_dual_geometry` so the duality relationship is verified automatically.
- Python files must pass `ruff format` or the pre-commit hook will reject the commit. Run `python -m ruff format <file>` before staging if you write or generate Python with non-standard formatting.

## Checklist

- Topology id is stable, lowercase, and treated as persisted data once released.
- Catalog metadata, discovered implementation, backend builder, and frontend render path agree on the same `geometry_key` and `render_kind`.
- New geometry constant is exported from both `topology_catalog_data.py` and `topology_catalog.py`.
- Generated cells have deterministic ids, valid neighbor ids, and documented adjacency behavior.
- Patch-depth or sizing limits are explicit and covered by tests.
- Picker thumbnail entry added to `tiling-preview-data.ts` and verified visually.
- Reference spec added to `backend/simulation/reference_specs/` with cell counts, degree histogram, and signature.
- Dual relationship cross-linked via `expected_dual_geometry` if applicable.
- Reference docs, known deviations, and fixtures are updated through repo-owned tools when they apply.
