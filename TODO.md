# TODO

Active work. Completed work lives in [CHANGELOG.md](CHANGELOG.md).

## Public Release Follow-up

The `v0.7.0` public preview is the latest tagged release. Keep this section for
follow-up work that affects future preview releases or the published site.

### Current preview limitations

- Keep `socolar-hexagonal` in the `Experimental` picker group until its
  implemented cut-and-project geometry receives independent manual visual
  review.
- Keep finite-sample verifier boundaries and exact-path render tolerances documented in the known-deviation notes until stronger verification replaces them.
- Remove the Pillow `CVE-2026-137940` waiver from `WAIVED_PIP_VULNS` in [tools/run_supply_chain_audit.py](tools/run_supply_chain_audit.py) once a fixed Pillow release can be installed.

### Future release follow-up

- Check the landing page and the wall on an Android phone, and in Firefox and desktop Safari. An iPhone has been tried.
- Add an automated post-deploy GitHub Pages smoke check if the preview release cadence becomes regular; the manual smoke routine and pre/post release publication guard now live in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#public-release-process).
- Revisit whether the verification-strength JSON report should become a CI artifact once there is a concrete consumer for it.

## Next

- Complete and record the independent manual visual review of `socolar-hexagonal`, then decide whether to promote it out of `Experimental`.

## Later

- Let a drawing be redone after undoing past it. Draw on a board after adding a tiling, undo both, then redo both: the tiling comes back, but the drawing does not. A wall snapshot keeps the drawings that can be undone, and not those that can be redone.
- Fill the remaining tiling gaps, in this order:
  - The remaining convex pentagon types would add only shapes, going by their published examples: types 3 and 12 have the neighbors of the hexagon grid, type 6 those of House and Prismatic, type 8 those of Cairo, and type 9 those of Type 7.
  - The Ammann A2 chair and the GLB binary tiling, which need an exact construction, and the square Fibonacci tiling, whose neighbor graph is an ordinary square grid.
  - More of the 3-uniform tilings. Nine of the 61 are here, chosen for a neighbor mix unlike the others. The exact coordinates of the rest are [published](https://chequesoto.info/tilings.html).
- Revisit `pinwheel` verification with stronger substitution-matrix and direct local-patch invariants, now that its contiguity is derived from exact segment-overlap neighbors on the exact-affine path.
- Explore larger-sample or quotient-surface periodic proofs if the current finite-sample verifier ever stops being discriminating enough for the catalog.
- Extend Shield decoration rendering beyond the current dead-state accenting if decoration metadata becomes authoritative across more visual states.

## Maybe

- Extend direct canonical patch fixtures to `chair` and `hat-monotile` only if there is a concrete need for more exactness than their metadata and local-reference coverage provides.
- Extend browser-visible rendering-bounds verification from geometry-level sanity into richer layout regression checks.
- Revisit Playwright runner/build coordination only if a second build target needs its own freshness checks; keep suite selection and site-build reuse centralized in the npm runner path.
