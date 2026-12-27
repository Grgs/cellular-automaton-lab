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
- Let a pinch zoom the enlarged board on a phone. Now it zooms the whole page, which pushes the tools off the screen. Boards allow the browser's own pinch (`touch-action: pinch-zoom` in [compare-panel.css](frontend/compare/compare-panel.css)), so the board would have to handle two fingers itself.
- Add an automated post-deploy GitHub Pages smoke check if the preview release cadence becomes regular; the manual smoke routine and pre/post release publication guard now live in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#public-release-process).
- Revisit whether the verification-strength JSON report should become a CI artifact once there is a concrete consumer for it.

## Endless For Never-Repeating Tilings

**Endless** works on tilings that repeat, and on all flat ones that never do, except
one. Kaleidoscope stays unavailable on all that never repeat.

Each tiling needs three things anywhere on the plane: the tiles in a view, the neighbors
of a tile, and a name for each tile that never changes, for links and refreshes. The
board of today has to stay a part of the plane, so that saved drawings still fit. Check
each against a larger patch from Python. The endless view asks a `TileSource`
([wall-plane.ts](frontend/standalone/wall-plane.ts)) in place of the repeated block.

Where large tiles split into smaller ones, describe the rule as a `SplitRule`
([aperiodic_split_loop.py](backend/simulation/aperiodic_split_loop.py)) and find its `loop`:
the steps that lead from the board's large tile to a piece of the same kind. Try the
pieces one after another, then pieces of pieces. A loop is right when the tiles above
the board hold all of it and reach past it on every side. A board of two large tiles can
only have one if the two also lie like that in the tiling itself.
[test_split_loops.py](tests/unit/test_split_loops.py) checks that. Older tilings have
their own `describe_splits` for the same data.

- Pinwheel 2-1: discuss whether there is a way. It shares a generator with Pinwheel, whose
  [SimilaritySplits](backend/simulation/aperiodic_exact_similarity.py) turns pieces as they
  are placed, so turning is not the problem. Size is: a tile splits into four pieces and
  one half their size, so each further step doubles the range of sizes. The plane then has
  no smallest tile, and tiles soon are too small to see or draw on. Ideas to weigh:
  - Split only the tiles above a certain size, which keeps all sizes within a fixed range.
    That is a different tiling from today's board, where every tile is split equally often,
    so the board and saved drawings would change. Check it against a published source first.
  - Go on for a few steps only, and stop at an edge farther out.
  - Leave it without Endless, and have the button say why instead of "Not for this tiling yet".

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
