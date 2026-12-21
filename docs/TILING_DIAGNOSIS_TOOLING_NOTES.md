# Tiling Diagnosis Tooling Notes

> **Status: condensed record.** These notes came from two focused diagnosis
> sessions, on `pinwheel` and then `shield`. Nearly all of the tooling gaps they
> found have since been closed. The full session log is in this file's git
> history. For current guidance see [TESTING_TILINGS.md](TESTING_TILINGS.md),
> and for the commands see [TOOLS.md](TOOLS.md).
>
> The browser review tools below (`browser review`, `check`, `sweep`, `diff`,
> and `workbench-samples`) and the frontend topology fixtures drove the earlier
> single-board editor. They were removed with it in December 2026.

## What The Sessions Produced

| Gap found | What closed it |
| --- | --- |
| Backend and rendered cell counts could disagree unnoticed | Consistency report and warnings in render-review summaries |
| Passing browser runs left no artifacts | `python -m tools browser check --success-artifacts` |
| Depth, host, and theme comparisons were manual | `python -m tools browser sweep` and `python -m tools browser diff` |
| Review guidance lived in operator memory | Profile-owned citations, checklists, and `profileExpectations` |
| Captures could record a loading frame | Stable readiness gate with `settleDiagnostics` |
| Summaries measured occupancy only | Advisory metrics for edge density, boundary dominance, gutters, orientation diversity, and radial symmetry |
| Samples were measured with one-off probes | `python -m tools browser workbench-samples` |
| Stale standalone builds looked like rendering bugs | Build manifest and runtime provenance in summaries |
| Overlap checks gave only pass or fail | `overlapHotspots` with pair summaries and family-aware policy labels |
| Frontend fixtures had no regeneration path | `python -m tools fixtures frontend` |
| Palette tests depended on click placement | State changes and pixel sampling by `cell.id` |
| Palette coverage was listed in two languages | One shared palette manifest |

## Still Open

- **Diagnosis journal.** An experiment loop does not emit one file recording the
  commands used, outputs generated, key metrics, and operator notes.
- **Acceptance criteria.** Visual metrics and profile expectations are advisory.
  No family owns thresholds, promotion rules, or a rule for when its fixture
  should be refreshed.
- **Transform breakdown.** Diagnostics cover the frontend adapter path, but do
  not show source geometry, backend-normalized geometry, and rendered geometry
  side by side.

## Lessons Worth Keeping

- Check backend cell count, frontend summary text, and build provenance before
  treating a visual difference as a geometry bug.
- Use clicks in browser tests only when hit-testing or editing is the behavior
  under test.
- Keep visual gap hiding in the draw path, not in the geometry cache.
