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

- Decide whether to keep the Analysis overlay now that every board draws its own population over the run. Its charts are kept for now.
- Replace the comparison wall's coarse viewport/CPU board-capacity heuristic in `frontend/compare/compare-capacity.ts` (six boards on wide, capable devices; four on narrow screens or devices with two cores or fewer) with an evidence-based capacity signal. Six was the old backend's payload ceiling; now that the browser runs every board, base the limit on measured render and simulation cost and tiling density. Keep a hard safety ceiling and the visible explanation, and never auto-remove existing boards when a resize or capability change lowers the recommended capacity.
- Complete and record the independent manual visual review of `socolar-hexagonal`, then decide whether to promote it out of `Experimental`.

## Later

- Revisit `pinwheel` verification with stronger substitution-matrix and direct local-patch invariants, now that its contiguity is derived from exact segment-overlap neighbors on the exact-affine path.
- Explore larger-sample or quotient-surface periodic proofs if the current finite-sample verifier ever stops being discriminating enough for the catalog.
- Extend Shield decoration rendering beyond the current dead-state accenting if decoration metadata becomes authoritative across more visual states.

## Maybe

- If the Analysis overlay stays, load its charts separately from the rest of the wall.
- Extend direct canonical patch fixtures to `chair` and `hat-monotile` only if there is a concrete need for more exactness than their metadata and local-reference coverage provides.
- Extend browser-visible rendering-bounds verification from geometry-level sanity into richer layout regression checks.
- Revisit Playwright runner/build coordination only if a second build target needs its own freshness checks; keep suite selection and site-build reuse centralized in the npm runner path.
