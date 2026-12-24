# Testing Strategy

`cellular-automaton-lab` uses a layered test strategy. The goal is to catch the cheapest failures first, then spend browser and full-stack time only on behavior that actually needs it.

In practice, the test stack is:

1. frontend static checks and unit tests
2. backend type checks and Python unit tests
3. the parity test that holds the browser engine to Python
4. topology validation and literature verification
5. browser end-to-end coverage of the built site with Playwright

The repository does not rely on a single “everything is tested in the browser” approach. Most logic is validated before a real browser is involved.

Generated contract surfaces are part of the cheapest layer. Run `python -m tools repo generated-check` after changing an authoritative registry.

## Tool Entrypoints

Prefer the repo-owned npm scripts and `python -m tools ...` commands when they exist. The npm scripts in [package.json](../package.json) call the same Python-first tools CLI through `tools/internal/python_tools_entry.mjs`, which keeps local runs aligned with CI and with the documented tool surface in [TOOLS.md](TOOLS.md).

Use direct `python -m pytest ...` commands for the Python unit tests. Those tests are mostly `unittest`-style test classes, but CI and local coverage use pytest as the collector/runner for backend suites.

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

When changed files can affect the built site, the pre-push stage rebuilds it
and enforces its bundle-size budget, so a stale `output/standalone/` directory
cannot hide a regression. Its inputs are the backend and configuration Python
and JSON the export reads, frontend source, `index.html`, and the package, Vite,
and site-builder configuration. Documentation-link checking likewise runs only for Markdown in the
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

Cold start is checked by the browser suite: `test_cold_start_is_quick` fails
when `window.__appStartupMs` exceeds 5 seconds.

Python type checking runs at both pre-commit and pre-push when the affected paths
include `pyproject.toml` or Python files under `backend/`, `tests/`, or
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
- every board the browser steps matches the Python rules
- topology descriptors and tiling metadata stay internally consistent
- the built site's wall, Lab, links, and saved runs still work in a browser

This keeps failures localized:

- TypeScript catches frontend contract drift.
- mypy catches backend and test harness contract drift.
- Python unit tests catch topology, rule, export, and tooling regressions.
- The parity test catches the browser engine drifting from Python.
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

- wall state, timelines, and run links
- the wall backend and engine against small fixtures
- pattern parsing and export behavior
- presets, share links, and theme

They should validate frontend logic that does not require a real browser.

Use frontend unit tests when:

- changing typed frontend state logic
- changing parsers or normalization helpers
- changing preset, share-link, or pattern behavior
- changing wall logic that can be exercised without full browser interaction

### 3. Python Type Checking

Backend and shared Python support code are checked with mypy:

```powershell
python -m mypy --config-file pyproject.toml
```

This protects:

- topology and catalog payload types
- the export's data shapes
- typed test harness and support utilities

The Python typing rules are intentionally strict, especially around backend code and shared test helpers. The goal is to catch contract drift before it reaches the export or the test infrastructure.

### 4. Python Unit Tests

Python unit tests live under [tests/unit](../tests/unit).

Run them with:

```powershell
python -m pytest -q -rs tests/unit -n auto
```

These cover:

- simulation engine and rule behavior
- topology models and validation
- the bootstrap catalog and the wall export
- seed comparison
- the browser engine's parity with Python
- startup guards and tool-level validation

Use unit tests for:

- pure backend logic
- topology and model math
- what the export writes
- parser and validation logic

If a change can be proven without a browser, it usually belongs here.

### 5. Browser Engine Parity

[tests/unit/test_wall_engine_parity.py](../tests/unit/test_wall_engine_parity.py) runs the TypeScript wall engine in Node and compares it with Python over every exported tiling and generation. It needs Node on the PATH.

```powershell
python -m pytest -q tests/unit/test_wall_engine_parity.py
```

Run it after changing a rule, the export, seed placement, or the browser engine. A new rule the engine should support fails it until it is ported.

### Parallel Python Runs

`-n auto` spreads a suite over all cores and is how CI runs it. It costs a few seconds to start the workers, so leave it off for a single file or when using a debugger.

### Python Skips And Cache

Use `-rs` on pytest commands when auditing the suite so skip reasons are visible:

```powershell
python -m pytest -q -rs tests/unit -n auto
```

To inspect skip markers directly:

```powershell
rg -n "skipTest|skipUnless|skipIf|pytest\\.skip|pytest\\.mark\\.skip|pytestmark" tests frontend -g "*.py" -g "*.ts"
```

Pytest cache is routed through `output/.pytest_cache` by the `[tool.pytest.ini_options]` table in [pyproject.toml](../pyproject.toml). That keeps local pytest state in the repo's ignored output area and avoids stale or inaccessible root `.pytest_cache` directories.

### 6. Topology And Descriptor Validation Tools

Some correctness checks live in dedicated tooling rather than ordinary unit tests:

```powershell
python -m tools tilings validate
python -m tools tilings verify
python -m tools fixtures reference --all --mode both --check
```

These validate geometry and tiling descriptors directly and check them against published constructions. They are part of the normal validation path because topology metadata is foundational to the export and to what the browser draws.

Use this tool whenever changing:

- topology catalog definitions
- periodic-face descriptor data
- topology builders or patch depths

### 7. Browser End-To-End Tests

Browser tests live under [tests/e2e](../tests/e2e).

The harness serves the built site, `output/standalone/`, from a local static
HTTP server; there is no other host. The suites are:

- `wall`: the wall and the Lab, from first visit through painting, links, saved
  runs, and undo
- `site`: every route from the downloaded tilings, a failed download, and cold
  start
- `compare_workbench`: the accessibility-first regression journeys for the wall
  (issues #261 and #267): shell navigation and preferences, theme, run
  configuration, resizable panels, removal with undo and redo, the Lab, viewport
  overflow, and console and page errors
- `all`: every suite

Useful entrypoints:

```powershell
npm run test:e2e:playwright
python -m tools test e2e --suite wall
python -m tools test e2e --suite site --jobs 1
python -m tools test playwright-suites
```

These forward into the unified Python tools CLI, which owns suite selection,
Linux browser-runtime repair, and build freshness. It reuses `output/standalone/`
when its build manifest matches the current checkout and rebuilds it otherwise.
The suite list comes from `tests/e2e/playwright_suite_support.py`.

Direct Python entrypoints expect a built site and are useful when debugging the
runner itself:

```powershell
npm run build
python -m unittest -q tests.e2e.test_playwright_suite_integrity
python -m unittest -q tests.e2e.test_playwright_wall
python -m unittest -q tests.e2e.test_playwright_site
```

`python -m tools test e2e` runs up to six browser workers side by side, about half the machine's cores. Each worker has its own browser and static host, and each worker's output is printed when it finishes. Use `--jobs` to change the count; `--jobs 1` runs the suite serially with live output.

Browser tests are the highest-cost layer. They should validate:

- real DOM wiring
- real pointer interaction on boards
- browser storage and address behavior
- the built site as a whole

They should not be the first place to test logic that already fits a unit test.

A failing browser test saves a screenshot, the page, the console, and browser
storage, in a temporary folder or under `E2E_ARTIFACTS_DIR` when it is set. Set
`E2E_CAPTURE_SUCCESS_ARTIFACTS=1` to keep them
for passing tests too.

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
python -m pytest -q -rs tests/unit -n auto
python -m tools tilings validate
python -m tools tilings report
python -m tools tilings report --format detail
python -m tools tilings report --format json
```

For changes that affect real UI flows, links, saved runs, or what the browser
downloads, add the browser suite:

```powershell
npm run smoke:standalone
python -m tools test e2e --suite all
```

Playwright troubleshooting:

- stale or missing built site: run `npm run build`
- one browser at a time, for a failure that needs a quiet machine:
  `python -m tools test e2e --suite wall --jobs 1`
- Linux browser library failures:
  `python -m tools test e2e` can repair missing Playwright browser libraries only on Debian/Ubuntu-style environments with `apt`, `apt-cache`, and `dpkg-deb`
- when those packaging tools are unavailable:
  install the listed shared libraries manually, then rerun the command you actually need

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
python -m pytest -q -rs tests/unit -n auto
python -m tools test e2e --suite all
python -m tools tilings validate
python -m tools tilings verify
python -m pre_commit run --hook-stage pre-push --all-files
```

## CI Strategy

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs these jobs on every
pull request and on direct pushes to `main`:

| Job | Waits for | Covers |
| --- | --- | --- |
| Build Site | — | Static site build, bundle-size budget |
| Frontend, Backend, And Tooling | — | Pre-push hooks, typed-source rules, typecheck, Vitest coverage, mypy, dead code, tiling validate/verify, generated-file freshness, Playwright suite integrity, doc links |
| Backend Unit Coverage | — | Python unit tests and the 75% coverage threshold; browser engine parity runs in its own step, not counted toward coverage |
| Backend Unit Tests (Windows) | — | Python unit tests on Windows (not a required check) |
| Playwright Browser | Build Site | Smoke test and browser suite against the built site |
| Build / Deploy GitHub Pages Demo | quality gates | `main` and manual runs only |

[`supply-chain-audit.yml`](../.github/workflows/supply-chain-audit.yml) adds the required
`Dependency Lock Consistency` and `Dependency Vulnerability Audit` checks and also runs daily.
[`main-ci-catch-up.yml`](../.github/workflows/main-ci-catch-up.yml) starts CI once a day when the
current `main` commit has no run, which happens after a Dependabot auto-merge.

The browser job waits only for the built site, not for the unit or tiling
checks, so one broken change can fail several jobs at once. Read the cheapest failing job
first. For merge problems and recurring dependency failures, see
[Routine Upkeep](MAINTENANCE.md#routine-upkeep).

Coverage is gated on every run, including pull requests. The backend unit
report must stay at or above 75% line coverage. The frontend Vitest
run enforces ratchet thresholds (configured in `vite.config.ts`) that are
deliberately lower because Vitest only measures unit-testable code; the
Playwright suites own the browser-driven paths that this measurement cannot
see. Raise the thresholds when coverage grows; do not lower them to admit a
regression.

## Where New Tests Should Go

Choose the cheapest layer that proves the behavior:

- frontend parser, wall state, link, or preset logic: Vitest
- backend topology, rule, export, or tooling logic: Python unit tests
- a rule or export change the browser must match: the parity test
- real DOM, pointer, storage, or multi-step browser flow: Playwright

Good rule of thumb:

- if no DOM is needed, do not use Playwright
- if the behavior is pure or nearly pure, prefer unit tests

## What Not To Rely On

The test strategy intentionally avoids a few things:

- no dependency on committed generated frontend runtime files
- no JavaScript unit-test harness that imports built artifacts from `output/`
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
