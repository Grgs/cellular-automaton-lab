# TODO

Active work. Completed work lives in [CHANGELOG.md](CHANGELOG.md).

## Public Release Follow-up

The `v0.6.0` public preview is the latest tagged release. The December 2026
redesign (the browser runs every tiling and rule, the Lab is an enlarged wall
board, Flask and Pyodide are gone) is on `main` and the deployed site, and is
listed under Unreleased in the changelog until the next tag.

### Current preview limitations

- Keep `socolar-hexagonal` in the `Experimental` picker group until its
  implemented cut-and-project geometry receives independent manual visual
  review.
- Keep finite-sample verifier boundaries and exact-path render tolerances documented in the known-deviation notes until stronger verification replaces them.
- Remove the Pillow `CVE-2026-137940` waiver from `WAIVED_PIP_VULNS` in [tools/run_supply_chain_audit.py](tools/run_supply_chain_audit.py) once a fixed Pillow release can be installed.

### Future release follow-up

- Check the landing page and the wall on a real phone; so far they have only been tried in emulated phone layouts.
- Add an automated post-deploy GitHub Pages smoke check if the preview release cadence becomes regular; the manual smoke routine and pre/post release publication guard now live in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#public-release-process).
- Revisit whether the verification-strength JSON report should become a CI artifact once there is a concrete consumer for it.

## Next

- Complete and record the independent manual visual review of `socolar-hexagonal`, then decide whether to promote it out of `Experimental`.

## Later

- Fill the remaining tiling gaps, in this order:
  - The rest of the twenty 2-uniform tilings: #5, #6, #8, #9, #17, #20, and whichever of #14 and #15 is not `triangular-square-2uniform`.
  - Convex pentagon tilings: types 8 and 9, then 3, then 10 to 13 and 15. Compare neighbor graphs first, since several pentagon tilings already look alike to a rule.
  - More aperiodic tilings, starting with those that have exact coordinates or reference code. Candidates are Ammann A3 and A4, Danzer's 7-fold, Goodman-Strauss 7-fold, Harriss's 9-fold, Equithirds, Conch, and Bowtie-Hexagon-Decagon.
  - The Ammann A2 chair and the GLB binary tiling, which need an exact construction, and the square Fibonacci tiling, whose neighbor graph is an ordinary square grid.
  - A chosen few of the 3-uniform tilings, and hyperbolic tilings such as {7,3}, which need new geometry and drawing work.
- Revisit `pinwheel` verification with stronger substitution-matrix and direct local-patch invariants, now that its contiguity is derived from exact segment-overlap neighbors on the exact-affine path.
- Explore larger-sample or quotient-surface periodic proofs if the current finite-sample verifier ever stops being discriminating enough for the catalog.
- Extend Shield decoration rendering beyond the current dead-state accenting if decoration metadata becomes authoritative across more visual states.

## Maybe

- Extend direct canonical patch fixtures to `chair` and `hat-monotile` only if there is a concrete need for more exactness than their metadata and local-reference coverage provides.
- Extend browser-visible rendering-bounds verification from geometry-level sanity into richer layout regression checks.
- Revisit Playwright runner/build coordination only if a second build target needs its own freshness checks; keep suite selection and site-build reuse centralized in the npm runner path.
