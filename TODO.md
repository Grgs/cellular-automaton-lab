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

## Later

- Let the enlarged board go on forever for ordinary drawings, on tilings that repeat. **Endless** can only repeat a pattern, and **Move** stops at the end of the board. Here the drawing would stay single, with empty tiles in every direction, and patterns could travel out onto them.
  - Step only the live area and its neighbors, laying out tiles as they are needed, as **Endless** does.
  - Decide what happens to patterns that keep growing, such as waves: they need a limit on live cells.
  - Save and share cells that lie off the board, in links, pattern files, and after a refresh.
  - Add a way back to the pattern after moving away from it.
  - Tilings that never repeat, and hyperbolic ones, keep the board they have.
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
