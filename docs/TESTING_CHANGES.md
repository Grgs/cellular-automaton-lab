# Testing Changes

Use this guide to choose focused tests for a change. The broader testing strategy lives in [TESTING.md](TESTING.md), and tiling-specific validation lives in [TESTING_TILINGS.md](TESTING_TILINGS.md).

## Baseline Checks

For most code changes, run the narrow checks that match the touched area plus any broader integration check needed for confidence.

Common baseline commands:

```powershell
npm run typecheck:frontend
npm run test:frontend
python -m mypy --config-file pyproject.toml
python -m pytest -q -rs tests/unit -n auto
python -m pytest -q -rs tests/api -n auto
```

Before release-oriented changes, also run the release-confidence commands in [README.md](../README.md) and [MAINTENANCE.md](MAINTENANCE.md).

## Example Test Choices

Use the smallest test set that proves the changed contract, then broaden when the change crosses a boundary:

```text
Change: add a pure rule with no UI preset
Run:    rule unit tests, simulation engine comparison, API rule metadata tests

Change: add a topology picker option
Run:    topology validation, registry tests, catalog/API tests, frontend geometry tests, Playwright picker flow

Change: change pattern import validation
Run:    parser tests, pattern import runtime tests, pattern IO tests, Playwright import/export flow
```

When adding a test, make the assertion describe the contract that could regress. For example, rule tests should assert transition behavior, not incidental canvas output:

```python
def test_rule_births_from_required_neighbor_count(self) -> None:
    rule = ExampleRule()
    ctx = build_context(
        0,
        neighbor_specs=[make_neighbor_spec(1, neighbor_id=f"n{index}") for index in range(3)],
    )

    self.assertEqual(rule.next_state(ctx), 1)
```

## If You Change A Rule

Run or update:

- direct unit tests for the rule behavior
- [tests/unit/test_simulation_engine.py](../tests/unit/test_simulation_engine.py)
- [tests/api/test_api_state_and_rules.py](../tests/api/test_api_state_and_rules.py) when metadata, defaults, randomization, or reset behavior changes
- frontend preset and pattern tests when presets or exported rule payloads change
- Playwright rule/picker or showcase tests when the browser flow changes

Suggested commands:

```powershell
python -m pytest -q tests/unit/test_simulation_engine.py
python -m pytest -q tests/api/test_api_state_and_rules.py
npm run test:frontend
python -m tools test e2e --suite rules_and_picker
```

## If You Change A Topology

Run or update:

- topology construction and validation tests
- topology implementation registry tests
- catalog/API tests for default rule, sizing, adjacency, and patch-depth behavior
- tiling descriptor validation
- literature/reference verification when source-backed invariants exist
- frontend geometry, overlap, render-bounds, and fixture tests
- Playwright topology/persistence coverage for user-visible families

Suggested commands:

```powershell
python -m tools tilings validate
python -m tools tilings verify
npm run fixtures:reference:check
npm run test:frontend -- frontend/geometry/polygon-overlap.test.ts frontend/geometry/render-bounds.test.ts
python -m pytest -q tests/unit/test_topology_validation.py
python -m pytest -q tests/api/test_api_state_and_rules.py
python -m tools test e2e --suite topology_and_persistence
```

## If You Change Presets Or Patterns

Run or update:

- preset listing and seed tests
- pattern parser/import/export tests
- pattern import runtime tests
- browser pattern/showcase tests when the visible flow changes

Suggested commands:

```powershell
npm run test:frontend -- frontend/presets.test.ts frontend/pattern-io.test.ts frontend/actions/pattern-import-runtime.test.ts
python -m tools test e2e --suite pattern_and_showcase
```

## If You Change Frontend UI Or Controls

Run or update:

- TypeScript type checking
- frontend unit tests for control models, bindings, session state, actions, and parsers
- Playwright tests for rendered workflows that jsdom cannot prove
- bundle-size checks when shell markup, CSS, or standalone output grows

Suggested commands:

```powershell
npm run typecheck:frontend
npm run test:frontend
npm run build:frontend
npm run check:bundle-size:fresh
npm run test:e2e:playwright:server
```

## If You Change The Comparison Wall

Run the Vitest files beside the module you touched, then the whole browser
suite on both hosts. Status text and DOM changes on the wall regularly break
journeys in unrelated suites, so a focused subset is not enough before a pull
request:

```powershell
npm run test:frontend -- frontend/compare
npm run test:e2e:playwright:compare-workbench
npm run test:e2e:playwright
```

Keep these behaviors intact. Each has been broken before or is easy to break:

- **Enforce limits against the pending selection**, not the boards on screen.
  Setup changes are coalesced into a delayed rebuild, so the DOM lags behind
  what the user asked for. Test rapid bursts in one JavaScript task, as
  `test_wall_rapid_board_removal_holds_the_one_board_minimum` does.
- **Route changes must be intentional.** The wall, the Lab (the wall with a
  board enlarged), and the old editor share the URL hash. A `share=` slot is
  opened once and kept only while its board stays enlarged; otherwise a reload
  would replace the wall with it again. `replaceState` fires no `hashchange`,
  so code that uses it must tell the router (`onRouteChange`).
- **Setting a `<select>` from code fires no `change` event.** Refresh any
  dependent preview explicitly.
- **Update paint undo state before announcing a change.** The undo and redo
  buttons refresh during that call, so a later update leaves them stale.
- **Show nothing new under a finger that is painting.** A tap's click lands after
  the stroke ends, on whatever is there by then. Buttons that appear when a board
  is painted belong off its cells, and painting must not move the boards.
- **Release the held clock whenever a stroke can end**, including when its board
  is removed, enlarged, or replaced. Otherwise playback stops for good.
- **Keep the browser engine equal to Python.** Painted boards run only in the
  browser, so a difference shows up as a board that behaves unlike Python's.
- **Dispose every mounted panel in tests.** Tests in one Vitest file share a `window`,
  so a leaked `hashchange` listener can fail a later, unrelated test.

Playwright modules run directly through `unittest` use the standalone bundle
that is already built. Run `npm run build:frontend:standalone` first or use the
npm scripts, which check freshness.

## If You Change Backend HTTP Or Persistence

Run or update:

- request model and payload contract tests
- API tests
- persistence, restore, transition planner, service, and coordinator tests
- browser tests when the visible workflow depends on the route behavior

Suggested commands:

```powershell
python -m mypy --config-file pyproject.toml
python -m pytest -q tests/api/test_command_parity.py tests/unit/test_requests.py
python -m pytest -q -rs tests/api -n auto
npm run test:e2e:playwright:server
```

## If You Change Standalone Runtime Or Build Output

Run or update:

- standalone build
- standalone smoke test
- bundle-size check
- standalone Playwright suite
- provenance-related tests when build manifests or runtime metadata change

Suggested commands:

```powershell
npm run check:bundle-size:fresh
npm run smoke:standalone
npm run test:e2e:playwright:standalone
```

## If You Change Dependencies Or Runtime Versions

Use Python and Node versions matching `.python-version` and `.node-version`. Run the
focused dependency PR gate; CI owns the clean Linux/Windows matrix and should be allowed
to run in parallel rather than duplicating every platform suite locally.

```shell
python -m tools dependencies check
npm run check:dependencies
```

If a bundler update moves bytes between chunks, compare with a `main` bundle manifest
and use the guarded explicit-category recalibration described in [TESTING.md](TESTING.md).
Do not raise a category ceiling until stable total size and the moved-out category explain
the change.

For failing Dependabot pull requests, see
[Routine Upkeep](MAINTENANCE.md#routine-upkeep).

## Updating Tests

- Prefer the cheapest test layer that proves the behavior.
- Keep tests close to the boundary they protect: pure logic in unit tests, HTTP contracts in API tests, real interaction flows in Playwright.
- Update expected fixtures only through repo-owned regeneration tools.
- When changing a test because UI structure moved, confirm the new selector describes the intended user-visible control.
- If a known limitation changes, update the relevant docs in the same change.

## Checklist

- The test layer matches the changed contract: unit for pure logic, API for payloads, Playwright for browser workflows.
- Expected fixtures were regenerated with repo-owned commands, not edited by hand.
- Selectors describe stable user-visible controls when browser tests change.
- Docs for known limitations, release notes, or developer workflows changed with the behavior they describe.
- The commands run locally are recorded in the final change summary or PR description.

## Validation Planner

Use the read-only planner to map changed paths to focused checks, the one local PR gate, and CI-owned checks. It proposes commands without executing them.

```powershell
python -m tools test plan --base origin/main
python -m tools test plan --changed frontend/controls/shell-clicks.ts
python -m tools test plan --format json
```

Without `--changed`, the planner combines `BASE...HEAD` with staged, unstaged, and untracked paths.
