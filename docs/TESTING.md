# Testing Strategy

`cellular-automaton-lab` uses a layered test strategy. The goal is to catch the cheapest failures first, then spend browser and full-stack time only on behavior that actually needs it.

In practice, the test stack is:

1. frontend static checks and unit tests
2. backend type checks and Python unit/API tests
3. topology and descriptor validation tools
4. candidate-sample and visual-diagnosis tooling
5. browser end-to-end coverage with Playwright

The repository does not rely on a single “everything is tested in the browser” approach. Most logic is validated before a real browser is involved.

Generated contract surfaces are part of the cheapest layer. Run `python -m tools repo generated-check` after changing an authoritative registry. In particular, `backend/application_commands/contracts.py` generates the frontend semantic-command and transport-path maps through `python -m tools repo command-contract --write`.

## Tool Entrypoints

Prefer the repo-owned npm scripts and `python -m tools ...` commands when they exist. The npm scripts in [package.json](../package.json) call the same Python-first tools CLI through `tools/internal/python_tools_entry.mjs`, which keeps local runs aligned with CI and with the documented tool surface in [TOOLS.md](TOOLS.md).

Use direct `python -m pytest ...` commands for Python unit, API, and Python e2e test directories. Those tests are mostly `unittest`-style test classes, but CI and local coverage use pytest as the collector/runner for backend suites.

The Playwright browser suites are still Python `unittest` modules internally. Run them through the npm Playwright scripts or `python -m tools test e2e` unless you are debugging the underlying runner itself.

## Local Git Guards

The repo also includes local git guards built on `pre-commit`. They catch privacy
leaks, obvious secret exposure, formatting problems, and static type errors before
code is pushed.

The guard stack uses:

- `pre-commit` as the hook runner
- `detect-secrets` for secret scanning
- a repo-local privacy scanner for local filesystem paths, consumer email addresses, and consumer cloud-share links
- a path-gated full-project mypy check for Python and mypy-configuration changes
- path-gated documentation-link and fresh standalone-bundle checks for the files those checks can validate

Enable the repository-managed hooks with:

```powershell
git config core.hooksPath .githooks
```

Git does not copy this local setting when cloning a repository. Run it once for
every new clone, then verify it with:

```powershell
git config --get core.hooksPath
```

The expected output is `.githooks`.

The tracked hook launchers use `python -m pre_commit` (or an available
`pre-commit` executable), so install the development requirements before
enabling them. Do not run `pre-commit install` while `core.hooksPath` points at
`.githooks`; pre-commit correctly refuses to overwrite a custom hook directory.

Run them manually with:

```powershell
python -m pre_commit run --all-files
python -m pre_commit run --hook-stage pre-push --all-files
npm run check:privacy
```

The change-aware `npm run check:ci-local` gate starts with the same full-repository
privacy scan. This provides backup coverage when hook setup is missing or broken;
it does not replace enabling the commit and push hooks.

When changed files can affect the standalone artifact, the pre-push stage
rebuilds the standalone frontend and enforces its bundle-size budget, so a stale
`output/standalone/` directory cannot hide a regression. Its inputs are the
packaged backend/configuration Python and JSON, frontend source, staged shell
assets, and the package, Vite, and standalone-builder configuration that creates
the artifact. Documentation-link checking likewise runs only for Markdown in the
repository root, `.github/`, and `docs/`; it validates local paths and
GitHub-style heading anchors directly from the filesystem without requiring a
local server or network access. The full-repository privacy and secret scans
remain unconditional. Run the standalone guard directly with
`npm run check:bundle-size:fresh`. Raw budgets for actively changing frontend
categories retain approximately `max(1%, 1 KiB)` of headroom; gzip ceilings
remain tighter and should only move with an intentional, measured bundle change.

For bundler upgrades that redistribute code between chunks, first compare the new JSON
manifest with a baseline from `main`. If total raw/gzip size remains within the guard,
recalibrate only the affected categories explicitly:

```shell
python -m tools build bundle-size --baseline baseline.json \
  --recalibrate-category js-runtime --recalibrate-category js-async
```

Recalibration applies the repository headroom policy and refuses meaningful total growth
by default. `--allow-total-growth` is an explicit exception for a reviewed total-size
increase, not a way to silence an unexplained regression.

Standalone cold start has a separate observed-baseline policy in
`tools/standalone_runtime_budget.json`. CI runs three fresh Chromium processes
with 4× CPU throttling, fails when the maximum exceeds the checked-in limit, and
uploads the raw report as `standalone-runtime-profile`. Reproduce that gate with
`python -m tools perf standalone-runtime --check-budget`; change the observed
baseline, explicit regression margin, and limit together when recalibrating it.

Python type checking runs at both pre-commit and pre-push when the affected paths
include `app.py`, `pyproject.toml`, or Python files under `backend/`, `tests/`, or
`tools/`. The hook checks the complete configured mypy project so cross-file
contracts remain accurate, while frontend-only changes skip it. Mypy reuses its
incremental cache on subsequent runs.

The privacy guard blocks patterns such as:

- Windows or POSIX home-directory paths
- consumer email addresses, including `@gmail.com` and `@outlook.com`
- consumer cloud-share links such as Google Drive, Dropbox, and OneDrive share URLs

If a line is intentionally safe and public, it can be allowlisted inline with:

```text
privacy-guard: allow
```

Use that sparingly. The intended default is to reject personal information, not to normalize it into the repo.

## Testing Goals

The overall strategy is designed to protect these boundaries:

- frontend contracts stay typed, buildable, and free of broad type escapes
- backend request handling and state transitions stay correct without needing a browser
- topology descriptors and tiling metadata stay internally consistent
- the real app shell, controls, editor flows, and persistence still work in a browser

This keeps failures localized:

- TypeScript catches frontend contract drift.
- mypy catches backend and test harness contract drift.
- Python unit/API tests catch state, persistence, request, and serialization regressions.
- Playwright catches real integration issues across the rendered UI.

## Test Layers

### 1. Frontend Static Checks

Frontend validation starts with:

```powershell
npm run typecheck:frontend
npm run build:frontend
```

What these protect:

- TypeScript contract correctness under the repo’s strict compiler settings
- the Vite production build
- import graph and bundling integrity
- architecture rules enforced through type surfaces

The frontend is treated as a fully typed source tree. CI also enforces structural invariants such as:

- no `@ts-nocheck`
- no `as unknown as`
- no open-ended `Record<string, unknown>` or `[key: string]: unknown` on normal contract surfaces
- no broad async/render helper types leaking into public frontend contracts

These checks matter because the repo intentionally pushes normalization and raw-value handling into small parser/validator seams instead of letting loose types spread through the app.

### 2. Frontend Unit Tests

Frontend unit/module tests run in Vitest:

```powershell
npm run test:frontend
```

These tests are aimed at browser-independent frontend behavior such as:

- control/view-model logic
- overlay and disclosure policy
- pattern parsing and export behavior
- preset and snapshot reconciliation behavior

They should validate frontend logic that does not require a real browser or Flask server.

Use frontend unit tests when:

- changing typed frontend state logic
- changing parsers or normalization helpers
- changing preset, overlay, or pattern behavior
- changing action/controller logic that can be exercised without full browser interaction

### 3. Python Type Checking

Backend and shared Python support code are checked with mypy:

```powershell
python -m mypy --config-file pyproject.toml
```

This protects:

- backend request and response contracts
- persisted snapshot shapes
- topology and catalog payload types
- typed test harness and support utilities

The Python typing rules are intentionally strict, especially around backend code and shared test helpers. The goal is to catch contract drift before it becomes a runtime issue in routes, restore flows, or test infrastructure.

### 4. Python Unit Tests

Python unit tests live under [tests/unit](../tests/unit).

Run them with:

```powershell
python -m pytest -q -rs tests/unit
```

These cover:

- simulation engine behavior
- transition planning
- persistence and restore logic
- topology models and validation
- request parsing and payload validation
- backend support utilities
- startup guards and tool-level validation

Use unit tests for:

- pure backend logic
- service and coordinator behavior
- topology/model math that does not need HTTP
- parser/validation logic

If a change can be proven without a Flask test client or a browser, it usually belongs here.

### 5. API Tests

API tests live under [tests/api](../tests/api).

Run them with:

```powershell
python -m pytest -q -rs tests/api
```

These tests verify:

- HTTP request validation
- route behavior
- serialized state, topology, and rule payloads
- reset/config/cell mutation flows
- persistence behavior through the HTTP layer

Use API tests when:

- changing route behavior
- changing payload schemas
- changing request parsing rules
- changing how backend mutations are exposed over HTTP

These tests should prove backend behavior without needing a real browser.

### Python Skips And Cache

Use `-rs` on pytest commands when auditing the suite so skip reasons are visible:

```powershell
python -m pytest -q -rs tests/unit
python -m pytest -q -rs tests/api
python -m pytest -q -rs tests/e2e
```

The expected local skip is [tests/unit/test_dev_processes_tool.py](../tests/unit/test_dev_processes_tool.py), which requires both a prebuilt standalone output directory and a procfs-backed environment. It usually skips on Windows because that process-kill integration path depends on procfs-style process inspection.

To inspect skip markers directly:

```powershell
rg -n "skipTest|skipUnless|skipIf|pytest\\.skip|pytest\\.mark\\.skip|pytestmark" tests frontend -g "*.py" -g "*.ts"
```

Pytest cache is routed through `output/.pytest_cache` by the `[tool.pytest.ini_options]` table in [pyproject.toml](../pyproject.toml). That keeps local pytest state in the repo's ignored output area and avoids stale or inaccessible root `.pytest_cache` directories.

### 6. Topology And Descriptor Validation Tools

Some correctness checks live in dedicated tooling rather than ordinary unit tests:

```powershell
python -m tools tilings validate
python -m tools fixtures frontend --all --check
```

This validates geometry and tiling descriptors directly. It is part of the normal validation path because topology metadata is foundational to both backend behavior and frontend rendering.

Use this tool whenever changing:

- topology catalog definitions
- periodic-face descriptor data
- geometry-related bootstrap payloads
- representative frontend topology fixtures used by browser-visible geometry or palette tests

### 7. Browser End-To-End Tests

Browser tests live under [tests/e2e](../tests/e2e).

The main Playwright-backed suites cover flows such as:

- overlays and editor behavior
- pattern import/export and showcase demos
- rules and topology picker behavior
- topology switching and persistence
- fixture-backed dead/live palette alias regressions for palette-heavy tilings

Non-interaction browser checks should prefer the review/test API over synthetic
canvas clicks. In practice:

- use canvas clicks when hit-testing, brush behavior, or editor interaction is
  the thing being tested
- use injected review topology plus cell-state mutation by `cell.id` when the
  thing being tested is rendered appearance or palette behavior

The palette alias regressions now follow that rule. They no longer click the
canvas to paint representative cells; they inject topology, set states by
`cell.id`, and sample the rendered pixels directly.

Useful entrypoints include:

```powershell
npm run test:e2e:playwright
npm run test:e2e:playwright:compare-workbench
npm run test:e2e:playwright:server
npm run test:e2e:playwright:standalone
npm run test:e2e:playwright:subset
npm run build:frontend:standalone
npm run build:standalone-and-test
python -m tools test playwright-suites
```

These npm scripts are the preferred local entrypoints because they forward into the unified Python tools CLI, which owns Playwright suite selection, Linux browser-runtime repair, and standalone-build setup when a suite needs it. The suite list comes from the Python Playwright manifest in `tests/e2e/playwright_suite_support.py`.

`npm run test:e2e:playwright:compare-workbench` is the focused regression gate
for the Compare workbench redesign tracked by issues #261 and #267. It runs the
same five accessibility-first journeys against both the local server and the
fresh standalone build. The gate covers shell navigation and preferences,
theme changes, editable run configuration, resizable desktop and narrow
panels, tabs and selected-tiling actions, removal with undo/redo, Compare-to-Lab
handoffs, viewport overflow, and console/page errors.

The runner now reuses `output/standalone/` when the existing build manifest matches the current checkout fingerprint. It only rebuilds the standalone bundle when required outputs are missing, the manifest is missing, or the build fingerprint no longer matches the current source tree.

Direct Python entrypoints are still useful when debugging CI internals, but they are not the preferred local path:

```powershell
python -m unittest -q tests.e2e.test_playwright_suite_integrity
python -m unittest -q tests.e2e.test_playwright_overlays_and_editor
python -m unittest -q tests.e2e.test_playwright_pattern_and_showcase
python -m unittest -q tests.e2e.test_playwright_rules_and_picker
python -m unittest -q tests.e2e.test_playwright_topology_and_persistence
```

The palette alias coverage is generated inside the shared Playwright case suite,
not maintained as one hand-written test per family. The current browser-backed
dead/live alias checks cover the fixture-backed palette-heavy families:

- `chair`
- `dodecagonal-square-triangle`
- `hat-monotile`
- `pinwheel`
- `robinson-triangles`
- `shield`
- `tuebingen-triangle`
- `turtle-monotile`

Those browser checks are intentionally narrower than the unit-level palette
invariants. Use the browser path when the question is “does the rendered canvas
still distinguish dead from live?”, not just “does the token resolver return
the expected color?”

For standalone specifically, direct Python entrypoints now expect prebuilt outputs under `output/standalone/`. Use:

```powershell
npm run test:e2e:playwright:standalone
```

or build the artifacts first:

```powershell
npm run build:frontend:standalone
python -m unittest -q tests.e2e.test_playwright_standalone_runtime
```

The repo still supports a chunked subset runner for local or CI-style shard debugging, even though the current GitHub workflow runs the server Playwright suite as one combined job:

```powershell
python -m unittest -q tests.e2e.playwright_chunk_subset
```

Browser tests are the highest-cost layer. They should validate:

- real DOM wiring
- real canvas interaction behavior
- browser storage/session behavior
- full backend/frontend integration

They should not be the first place to test logic that already fits a unit or API test.

### Browser Diagnosis And Failure Investigation

Use the browser-diagnosis tools when you need a focused local answer instead of a full Playwright suite run.

Preferred paths:

- Full suite or feature suite: use the npm Playwright entrypoints.
- Structural-first candidate exploration for a patch-depth family: use `python -m tools browser workbench-samples`.
- Visual inspection of one rendered topology: use `python -m tools browser review`.
- Host-owned local debugging with guaranteed startup and cleanup: use `python -m tools browser check`.
- Small comparison matrix across hosts, themes, or sizes: use `python -m tools browser sweep`.
- One HTML/PNG comparison artifact from a sweep: use `python -m tools browser diff`.

Family sample workbench examples:

```powershell
python -m tools browser workbench-samples --family shield --patch-depth 3
python -m tools browser workbench-samples --family shield --patch-depth 3 --browser-review --host standalone
python -m tools browser workbench-samples --family pinwheel --patch-depth 3
python -m tools browser workbench-cleanup --family shield --patch-depth 3
python -m tools browser workbench-cleanup --family shield --patch-depth 3 --browser-review --host standalone --theme dark
```

Use the workbench when:

- comparing candidate representative windows or crop rules
- measuring count, connectivity, hole behavior, bounds drift, and overlap diagnostics across candidates
- attaching browser review to an explicit candidate topology instead of only the shipped family/depth patch

Current v1 strategy support:

- `baseline` for any patch-depth family
- `shield` `representative-window` only as a compatibility artifact path; exact symbolic shield output no longer changes with those legacy threshold values
- `shield` `trace-cleanup-scale` only as a compatibility artifact path; exact symbolic shield output no longer changes with those legacy cleanup values

Use the geometry cleanup workbench when the representative sample is already fixed and the question is instead:

- how much topology-space cleanup removes overlap
- how much bounds drift that cleanup introduces
- whether the browser-visible gutter risk stays acceptable under the current draw-only seam bridge

Direct render review examples:

```powershell
python -m tools browser review --list-profiles
python -m tools browser review --profile pinwheel-depth-3
python -m tools browser review --profile pinwheel-depth-3 --literature-review
python -m tools browser review --profile pinwheel-depth-3 --literature-review --reference C:\path\to\pinwheel-reference.png
```

Managed runner examples:

```powershell
python -m tools browser check --host standalone --render-review --profile pinwheel-depth-3
python -m tools browser check --host standalone --render-review --profile pinwheel-depth-3 --literature-review
python -m tools browser check --host server --unittest tests.e2e.playwright_case_suite.CellularAutomatonUITests.test_pinwheel_topology_switch_renders_aperiodic_patch
python -m tools browser check --host server --success-artifacts --unittest tests.e2e.playwright_case_suite.CellularAutomatonUITests.test_pinwheel_topology_switch_renders_aperiodic_patch
```

Sweep example:

```powershell
python -m tools browser sweep --profile pinwheel-depth-3 --patch-depths 3,4 --hosts standalone,server
python -m tools browser sweep --profile pinwheel-depth-3 --patch-depths 3,4 --hosts standalone,server --literature-review
```

Diff-review examples:

```powershell
python -m tools browser diff --profile pinwheel-depth-3 --patch-depths 3,4 --hosts standalone,server
python -m tools browser diff --sweep-manifest output/render-review-sweeps/<run>/sweep-manifest.json
```

Literature-review conventions:

- `--literature-review` requires `--profile`.
- Profiles store citations, source URLs, cache filenames, and review notes; the repo does not store literature images.
- The default local cache is `output/literature-reference-cache/`.
- Explicit `--reference` always overrides the cache.
- If no cached image exists, the render review still succeeds and records a missing-reference warning in the JSON summary and run manifest.

Repo-scoped process inspection and cleanup:

```powershell
python -m tools repo cleanup
python -m tools repo processes list
python -m tools repo processes kill --stale-browser-hosts
python -m tools repo processes kill --port 5000
```

Artifact locations:

- Successful direct render-review outputs default to `output/render-review/`.
- Direct render-review failure artifacts default to `output/render-review-artifacts/`.
- Literature reference cache defaults to `output/literature-reference-cache/`.
- Standalone builds now emit `output/standalone/build-manifest.json`.
- Managed runner `--render-review` runs default the PNG, JSON summary, and optional montage into `output/browser-check/<timestamp-mode-host>/`.
- Managed runner outputs default to `output/browser-check/<timestamp-mode-host>/`.
- Managed runner `--unittest` runs place delegated browser-test failure bundles under `output/browser-check/<timestamp-mode-host>/test-artifacts/`.
- Managed runner `--unittest --success-artifacts` runs also preserve a per-test success bundle under `output/browser-check/<timestamp-mode-host>/test-artifacts/`.
- Sweep runs default to `output/render-review-sweeps/<timestamp-profile>/`.
- Diff-review runs write `review-diff.html` and `review-diff.png` next to the sweep manifest, or under `output/render-review-diffs/<timestamp-profile>/` when they run a sweep themselves.
- Family sample workbench runs default to `output/family-sample-workbench/<timestamp-family-depth>/`, with one `workbench-manifest.json` plus one subdirectory per candidate.
- Geometry cleanup workbench runs default to `output/geometry-cleanup-workbench/<timestamp-family-depth>/`, with one `workbench-manifest.json` plus one subdirectory per cleanup candidate.

Shared failure artifact bundle:

- `canvas.png`
- `page.png`
- `page.html`
- `console.txt`
- `render-summary.json`
- host logs such as standalone or server stdout and stderr
- `run-manifest.json`

Managed runner manifests for successful render reviews also record:

- `renderPng`
- `renderSummary`
- `renderMontage` when present
- `runtimeProvenance`
- `provenanceWarnings`
- `transformSummary`
- `literatureReferenceStatus` when literature review was requested or an explicit reference was used
- `literatureWarnings` when the review ran without a cache hit
- `consistencyWarnings` when the review summary surfaced any

Render-review JSON summaries now also record:

- `transformReport`
- `runtimeProvenance`
- `provenanceWarnings`
- `settleDiagnostics`
- `visualMetrics`

Render-review capture now waits for a stable readiness tuple before saving PNGs
or JSON summaries. A hidden loading overlay is no longer sufficient on its own.
The settle gate now requires:

- `window.__appReady === true`
- no active blocking activity message or kind
- non-placeholder `gridSizeText`
- non-empty `generationText`
- stable topology/render summary state across three polls

This change was motivated by a dark-mode standalone `shield` run that captured a
transient `Building tiling...` frame even though the command itself succeeded.

The standard render-review payload now also includes advisory visual metrics
such as:

- visible occupied-field aspect ratio
- edge density
- boundary dominance
- gutter score
- orientation diversity when orientation tokens are present
- 12-sector occupancy and derived radial-symmetry score when render diagnostics
  expose the needed aggregate inputs

Named render-review profiles also now carry advisory `profileExpectations`:

- short manual-review checklist items owned by the profile
- exact expected-warning matching for known host- or family-specific warnings
- missing vs unexpected warning classification in the JSON summary

These expectations are advisory only. They do not change exit status or fail a
review command on their own.

Managed runner manifests for successful `--unittest --success-artifacts` runs also record:

- `successArtifactsRequested`
- `testArtifactsDir`

Defaults:

- `python -m tools browser review` is the preferred visual-inspection entrypoint.
- `python -m tools browser check` is the preferred direct-debug entrypoint when host lifecycle, logs, and cleanup must be owned by one command.
- `python -m tools browser sweep` is the preferred entrypoint when a diagnosis loop needs a small matrix comparison rather than one run.
- npm Playwright entrypoints remain the preferred full-suite path.
- `python -m tools repo cleanup` is the quick stale-localhost cleanup fallback.
- `python -m tools repo processes` is the narrow inspection/kill fallback when you need to inspect or terminate repo-owned browser/server helper processes directly.

If a visual-review run depends on standalone provenance being current, rebuild
the frontend outputs on the current HEAD first:

```powershell
npm run build:frontend
npm run build:frontend:standalone
```

## Recommended Local Workflow

For most frontend-only changes:

```powershell
npm run typecheck:frontend
npm run build:frontend
npm run test:frontend
```

For backend-only changes:

```powershell
python -m mypy --config-file pyproject.toml
python -m pytest -q -rs tests/unit
python -m pytest -q -rs tests/api
python -m tools tilings validate
python -m tools tilings report
python -m tools tilings report --format detail
python -m tools tilings report --format json
```

For changes that affect real UI flows, controls, persistence, or topology switching, add the relevant Playwright suite:

```powershell
npm run test:e2e:playwright:server
npm run test:e2e:playwright:standalone
```

Quick failure-class mapping:

- server-host browser failures: `npm run test:e2e:playwright:server`
- standalone browser failures: `npm run test:e2e:playwright:standalone`
- full browser sweep: `npm run test:e2e:playwright`
- shard debugging with `PLAYWRIGHT_SUBSET_*`: `npm run test:e2e:playwright:subset`

Playwright troubleshooting:

- missing server-host browser behavior:
  run `npm run test:e2e:playwright:server`
- missing standalone-only browser behavior:
  run `npm run test:e2e:playwright:standalone`
- stale or missing standalone bundle:
  run `npm run build:frontend:standalone`
- full browser regression sweep:
  run `npm run test:e2e:playwright`
- shard-specific server regression:
  run `npm run test:e2e:playwright:subset`
- Linux browser library failures:
  `python -m tools test e2e` can repair missing Playwright browser libraries only on Debian/Ubuntu-style environments with `apt`, `apt-cache`, and `dpkg-deb`
- when those packaging tools are unavailable:
  install the listed shared libraries manually, then rerun the npm Playwright command you actually need

For broad refactors or release confidence, run the full local sweep:

```powershell
npm run typecheck:frontend
npm run build:frontend
npm run test:frontend
npm run check:bundle-size:fresh
npm run smoke:standalone
npm run check:doc-links
npm run audit:supply-chain
python -m mypy --config-file pyproject.toml
python -m pytest -q -rs tests/unit tests/api tests/e2e
python -m tools tilings validate
python -m tools tilings verify
python -m pre_commit run --hook-stage pre-push --all-files
```

## CI Strategy

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs these jobs on every
pull request and on direct pushes to `main`:

| Job | Waits for | Covers |
| --- | --- | --- |
| Build Frontend Artifacts | — | Server and standalone builds, bundle-size budget |
| Frontend, Backend, And Tooling | — | Pre-push hooks, typed-source rules, typecheck, Vitest coverage, mypy, dead code, tiling validate/verify, generated-file freshness, Playwright suite integrity, doc links |
| Backend Unit Coverage | — | Python unit tests |
| Backend Unit Tests (Windows) | — | Python unit tests on Windows (not a required check) |
| Backend API Coverage | frontend artifacts | API tests |
| Backend Coverage Report | unit and API coverage | Combined coverage threshold |
| Playwright Server | frontend artifacts | Browser suite against Flask |
| Playwright Standalone Browser | frontend artifacts | Standalone smoke test, throttled startup budget, browser suite |
| Build / Deploy GitHub Pages Demo | quality gates | `main` and manual runs only |

[`supply-chain-audit.yml`](../.github/workflows/supply-chain-audit.yml) adds the required
`Dependency Lock Consistency` and `Dependency Vulnerability Audit` checks and also runs daily.
[`main-ci-catch-up.yml`](../.github/workflows/main-ci-catch-up.yml) starts CI once a day when the
current `main` commit has no run, which happens after a Dependabot auto-merge.

The browser jobs wait only for the built artifacts, not for the unit, API, or tiling
checks, so one broken change can fail several jobs at once. Read the cheapest failing job
first. For merge problems and recurring dependency failures, see
[Routine Upkeep](MAINTENANCE.md#routine-upkeep).

Coverage is gated on every run, including pull requests. The combined backend
unit + API report must stay at or above 75% line coverage. The frontend Vitest
run enforces ratchet thresholds (configured in `vite.config.ts`) that are
deliberately lower because Vitest only measures unit-testable code; the
Playwright suites own the browser-driven paths that this measurement cannot
see. Raise the thresholds when coverage grows; do not lower them to admit a
regression.

## Where New Tests Should Go

Choose the cheapest layer that proves the behavior:

- frontend parser, selector, overlay, preset, or reconciliation logic: Vitest
- backend planner, service, model, request, or persistence logic: Python unit tests
- route or payload behavior: API tests
- real DOM, canvas, storage, or multi-layer browser flow: Playwright

Good rule of thumb:

- if no DOM is needed, do not use Playwright
- if no HTTP boundary is needed, do not use API tests
- if the behavior is pure or nearly pure, prefer unit tests

## What Not To Rely On

The test strategy intentionally avoids a few things:

- no dependency on committed generated frontend runtime files
- no JavaScript unit-test harness that imports built artifacts from `static/`
- no broad “browser tests will catch it later” philosophy

The repo expects correctness to be established first through typed contracts and lower-cost tests, then confirmed in the browser.

## Test Maintenance Principles

When adding or refactoring tests:

- keep helpers typed and exact
- prefer endpoint-specific or feature-specific helpers over generic “do anything” test utilities
- add browser coverage only for behavior that truly needs a browser
- update CI guards when architectural invariants change
- keep topology and descriptor validation close to the data they protect

The best outcome is a test suite that is fast to debug, layered by cost, and aligned with the actual architecture of the app.
