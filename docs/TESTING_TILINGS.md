# Testing Tilings

This file is the quick guide for validating tiling work.

## Core Commands

### 1. Geometric sanity

```powershell
python -m tools tilings validate
```

Use this first. It tells you whether the catalog tilings build and pass the topology validator.

### 2. Literature verification

```powershell
python -m tools tilings verify
```

Use this second. It checks the canonical samples against the source-backed invariants in `backend/simulation/literature_reference_specs.py`.

It now also checks that canonical samples are contiguous in the topology neighbor graph. That means `python -m tools tilings verify` can fail even when `python -m tools tilings validate` still passes, because graph contiguity is now treated as a literature-backed invariant rather than only a shared-validator option.

It also now checks that canonical samples do not enclose empty holes in the merged topology surface. That means a tiling can be connected and overlap-free, yet still fail literature verification if it forms a ring of cells around bounded empty gaps.

For periodic families, it also checks periodic-face descriptor semantics, exact interior vertex-star sets/frequencies, and selected reciprocal dual-family invariants. For strengthened substitution families, it can also check exact polygon-area frequencies and rooted local-reference fixtures rather than relying only on counts/signatures.

### 3. Focused verifier unit tests

```powershell
python -m pytest -q tests/unit/test_literature_reference_verification*.py
```

Use this when changing verifier behavior, specs, or signatures. The verifier suite is split across `test_literature_reference_verification.py` (general/catalog/tool-level), `test_literature_reference_verification_periodic.py` (periodic-face descriptor checks), and `test_literature_reference_verification_aperiodic.py` (aperiodic family checks plus fixture-mismatch reporting).

### 4. Full backend regression sweep

```powershell
python -m pytest -q -rs tests/unit -n auto
python -m mypy --config-file pyproject.toml
```

Use this before committing verifier or generator changes.

### 5. Polygon no-overlap checks

```powershell
python -m pytest -q tests/unit/test_topology_validation.py
```

Use this when a tiling looks visually stacked or suspicious. It catches topology-space polygon overlap with Shapely. The wall draws the exported polygons as they are, with no transform of its own, so topology-space checks also cover what the browser shows.

`recommended_validation_options(...)` now keeps overlap checks strict for the exact edge-sharing families, including `shield` after the exact marked substitution migration.

### 6. Verification-strength report

```powershell
python -m tools tilings report
```

Use this when you want a quick per-family summary of which invariant layers are currently active, such as descriptor checks, local-reference fixtures, exact-path verification, or strict validation.

### 7. Dead-cell palettes

For family-specific dead palettes, `frontend/canvas/family-dead-palette-manifest.json`
declares each family's variants. The picker previews read it through
`python -m tools tilings preview`. When adding a new tiling with custom dead-state
colors, update that manifest first.

### 8. Reference fixture drift check

```powershell
npm run fixtures:reference:check
```

Use this when generator or verifier changes may affect checked-in rooted local-reference or canonical patch fixtures. It reports fixture drift without rewriting the JSON files. To intentionally update fixtures, run `python -m tools fixtures reference --all --mode both` and review the resulting git diff.

### 9. Visual review

Look at the tiling in the app. Build the site and serve it:

```powershell
npm run build
npm run preview
```

Add the tiling with the wall's board picker and enlarge its board. The wall shows
a patch tiling at the depth its seeding policy picks; another depth opens from a
run link or pattern file that names it. For a sketch that is not in the catalog yet, use
`python -m tools tilings sketch`, which writes an SVG.

## How To Read Failures

- `python -m tools tilings validate` fails
  - likely generator bug
  - possibly topology validation options are too strict or too loose for that family
- `python -m tools tilings verify` fails
  - generator drift
  - wrong source-backed invariant
  - stale expected signature after an intentional generator change
  - canonical sample is disconnected in the topology graph even though geometry sanity still passes
  - canonical sample leaves enclosed empty holes even though connectivity and overlap checks still pass
- `test_literature_reference_verification` fails
  - spec coverage mismatch
  - verifier behavior changed
  - signature or sample-mode expectation changed
- overlap-focused topology tests fail
  - real positive-area overlap between polygons
- `test_wall_engine_parity` fails
  - the export no longer matches what Python builds
  - a rule changed in Python and not in the browser engine, or the reverse

## Recommended Workflow

1. Change generator, verifier, or spec.
2. Run `python -m tools tilings validate`.
3. Run `python -m tools tilings verify`.
4. If signatures changed intentionally, update the spec and rerun.
5. Run the focused verifier unit test.
6. Run the full backend regression sweep.
7. If a tiling looks stacked or obscured, run the overlap-focused checks too.
8. Run the parity test, and look at the tiling in the app.

## Notes

- Regular and periodic families are verified on canonical `3x3` samples.
- Periodic families now read their canonical sample size from the reference spec; the current shipped catalog still uses `3x3`.
- Aperiodic families are verified on patch-depth samples.
- Several strengthened substitution families also use checked-in rooted local-reference fixtures.
- Pinwheel has an exact-affine verification path and derives contiguity from exact positive-length segment-overlap neighbors, so it should not be treated like the other families when debugging verification failures.
- Canonical-sample contiguity is now part of literature verification, so a family can be geometrically sane but still blocked if its neighbor graph splits into multiple components.
- Canonical-sample hole freedom is now part of literature verification too, so a family can be connected and overlap-clean but still blocked if it surrounds bounded empty regions.
