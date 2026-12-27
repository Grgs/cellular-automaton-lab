# TODO

Active work. Completed work lives in [CHANGELOG.md](CHANGELOG.md).

## Public Release Follow-up

The `v0.7.0` public preview is the latest tagged release. Keep this section for
follow-up work that affects future preview releases or the published site.

### Current preview limitations

- Keep finite-sample verifier boundaries and exact-path render tolerances documented in the known-deviation notes until stronger verification replaces them.
- Remove the Pillow `CVE-2026-137940` waiver from `WAIVED_PIP_VULNS` in [tools/run_supply_chain_audit.py](tools/run_supply_chain_audit.py) once a fixed Pillow release can be installed.

### Future release follow-up

- Check the landing page and the wall on an Android phone, and in Firefox and desktop Safari. An iPhone has been tried.
- Add an automated post-deploy GitHub Pages smoke check if the preview release cadence becomes regular; the manual smoke routine and pre/post release publication guard now live in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#public-release-process).
- Revisit whether the verification-strength JSON report should become a CI artifact once there is a concrete consumer for it.

## Endless For Never-Repeating Tilings

**Endless** works on tilings that repeat, and on most that never do. Five of those are
left. Kaleidoscope stays unavailable on all that never repeat.

Each tiling needs three things anywhere on the plane: the tiles in a view, the neighbors
of a tile, and a name for each tile that never changes, for links and refreshes. The
board of today has to stay a part of the plane, so that saved drawings still fit. Check
each against a larger patch from Python. The endless view asks a `TileSource`
([wall-plane.ts](frontend/standalone/wall-plane.ts)) in place of the repeated block.

Where large tiles split into smaller ones, describe the rule as a `SplitRule`
([aperiodic_split_loop.py](backend/simulation/aperiodic_split_loop.py)) and find its `loop`:
the steps that lead from the board's large tile to a piece of the same kind. Try the
pieces one after another, then pieces of pieces. A loop is right when the tiles above
the board hold all of it and reach past it on every side.
[test_split_loops.py](tests/unit/test_split_loops.py) checks that. Older tilings have
their own `describe_splits` for the same data.

- Chair, P-Pentomino, and Sphinx. Their boards are two large tiles that never lie like
  this in the tiling itself, not among 4,096 tiles, and the two have no loop in common
  up to six steps. Each alone has one. So one of the two has to be replaced by a tile that
  does occur beside the other, and drawings on that half will no longer fit.
- Pinwheel and Pinwheel 2-1, which share a generator. Their tiles lie in ever more
  directions, so [wall-splits.ts](frontend/standalone/wall-splits.ts) has to turn pieces
  as it places them. Pinwheel 2-1 also has ever smaller tiles.

## Later

- Fill the remaining tiling gaps, in this order:
  - The square Fibonacci tiling, whose neighbor graph is an ordinary square grid.
  - More of the 3-uniform tilings. Nine of the 61 are here, chosen for a neighbor mix unlike the others. The exact coordinates of the rest are [published](https://chequesoto.info/tilings.html).
- Revisit `pinwheel` verification with stronger substitution-matrix and direct local-patch invariants, now that its contiguity is derived from exact segment-overlap neighbors on the exact-affine path.
- Explore larger-sample or quotient-surface periodic proofs if the current finite-sample verifier ever stops being discriminating enough for the catalog.
- Extend Shield decoration rendering beyond the current dead-state accenting if decoration metadata becomes authoritative across more visual states.

## Maybe

- Extend direct canonical patch fixtures to `chair` and `hat-monotile` only if there is a concrete need for more exactness than their metadata and local-reference coverage provides.
- Extend browser-visible rendering-bounds verification from geometry-level sanity into richer layout regression checks.
- Revisit Playwright runner/build coordination only if a second build target needs its own freshness checks; keep suite selection and site-build reuse centralized in the npm runner path.
