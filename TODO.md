# TODO

Active work. Completed work lives in [CHANGELOG.md](CHANGELOG.md).

## Public Release Follow-up

The `v0.5.0` public preview is the latest tagged release. Current development
targets `v0.6.0`. Keep this section for follow-up work that affects future
preview releases or the published standalone demo.

### Current preview limitations

- Keep `socolar-hexagonal` in the `Experimental` picker group until its
  implemented cut-and-project geometry receives independent manual visual
  review.
- Keep the standalone artifact's Pyodide size and cold-start cost explicit.
  The runtime is now vendored into the artifact; there is no remaining CDN or
  separate-backend requirement.
- Keep finite-sample verifier boundaries and exact-path render tolerances documented in the known-deviation notes until stronger verification replaces them.

### Future release follow-up

- Add an automated post-deploy GitHub Pages smoke check if the preview release cadence becomes regular; the manual smoke routine and pre/post release publication guard now live in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#public-release-process).
- Revisit whether the verification-strength JSON report should become a CI artifact once there is a concrete consumer for it.

## Next

- Replace the comparison wall's coarse viewport/CPU board-capacity heuristic (currently six boards on capable/wide devices and four on narrow or low-core devices) with an evidence-based capacity signal. Evaluate measured render/simulation cost, tiling density, and backend-advertised limits; keep the hard safety ceiling and visible explanation, and never auto-remove existing boards when a resize or capability change lowers the recommended capacity.
- Investigate `test_running_does_not_reopen_an_auto_hidden_overlay_drawer` if it fails again. It failed once locally in December 2026, then passed eight repeated runs on each host.
- Complete and record the independent manual visual review of `socolar-hexagonal`, then decide whether to promote it out of `Experimental`.

## Later

- Revisit `pinwheel` verification with stronger substitution-matrix and direct local-patch invariants, now that its contiguity is derived from exact segment-overlap neighbors on the exact-affine path.
- Explore larger-sample or quotient-surface periodic proofs if the current finite-sample verifier ever stops being discriminating enough for the catalog.
- Extend Shield decoration rendering beyond the current dead-state accenting if decoration metadata becomes authoritative across more visual states.

## Maybe

- Comparison wall: load the analysis charts separately from the rest of the wall.
- Extend direct canonical patch fixtures to `chair` and `hat-monotile` only if there is a concrete need for more exactness than their metadata and local-reference coverage provides.
- Extend browser-visible rendering-bounds verification from geometry-level sanity into richer layout regression checks.
- Revisit polygon/regular geometry sharing only if square, hex, and triangle adapters start duplicating overlay or hit-test policy; keep their local math unless a shared path is clearly simpler.

## Remaining After This Cleanup

- Extend canonical type-surface drift checks beyond the current controller-view/editor/controller-sync-session/actions slice only if more frontend barrels start restating payload shapes instead of reusing canonical request and domain types.
- Revisit Playwright runner/build coordination only if new host types or non-standalone artifact builds need their own freshness checks; keep suite selection and standalone build reuse centralized in the npm runner path.
- Remove or simplify the remaining compatibility-only shield workbench knobs (`representative-window`, `trace-cleanup-scale`) once no one needs artifact continuity with the old image-derived workflow.
- Revisit the interaction router only if idle click/context-menu behavior grows new gesture modes; pointer-session start/update/cancel/commit flow should stay in the session modules.
- Revisit drawer composition only if new UI sections appear; section-local field growth should stay in the section builders, not return to one broad `drawer.ts`.
