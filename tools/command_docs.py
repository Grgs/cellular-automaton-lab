from __future__ import annotations

from dataclasses import dataclass
from typing import Final


@dataclass(frozen=True)
class CommandDoc:
    path: tuple[str, ...]
    group: str
    summary: str
    details: str
    examples: tuple[str, ...]

    @property
    def label(self) -> str:
        return "python -m tools " + " ".join(self.path)


@dataclass(frozen=True)
class GroupDoc:
    key: str
    title: str
    intro: str


GROUPS: Final[tuple[GroupDoc, ...]] = (
    GroupDoc("build", "Build", "Build and inspect the static site."),
    GroupDoc("rules", "Rules", "Render and inspect automaton rule evolution."),
    GroupDoc("tilings", "Tilings", "Validate, verify, preview, sketch, and scaffold tilings."),
    GroupDoc("fixtures", "Fixtures", "Regenerate or check checked-in fixture files."),
    GroupDoc("bootstrap", "Bootstrap", "Export the bootstrap catalog the page starts from."),
    GroupDoc("browser", "Browser", "Run the smoke check against the built site."),
    GroupDoc(
        "test",
        "Tests",
        "Run Playwright suites, backend coverage, and build status.",
    ),
    GroupDoc("security", "Security", "Run privacy, secret-scanning, and supply-chain checks."),
    GroupDoc("perf", "Performance", "Run engine and topology performance investigations."),
    GroupDoc("repo", "Repo", "Run repo-level maintenance commands."),
    GroupDoc(
        "dependencies",
        "Dependencies",
        "Check and update npm, Python, and lock-tool dependency pins.",
    ),
)


COMMANDS: Final[tuple[CommandDoc, ...]] = (
    CommandDoc(
        ("dependencies", "check"),
        "dependencies",
        "Check direct package freshness, locks, Node, and optional audits.",
        "Queries npm and PyPI release tags instead of relying on runtime-filtered outdated output, verifies source pins against their lockfiles, enforces matching `.node-version`, `.nvmrc`, `package.json`, and `.python-version` pins, and can run npm audit plus pip-audit with `--audit`. Use `--offline` for deterministic structural checks and skip-version flags only in a constrained diagnostic environment.",
        (
            "python -m tools dependencies check",
            "python -m tools dependencies check --audit",
            "python -m tools dependencies check --offline",
        ),
    ),
    CommandDoc(
        ("dependencies", "update"),
        "dependencies",
        "Update direct npm/Python pins and regenerate every dependency lock.",
        "Resolves latest registry tags, refreshes package-lock.json, bootstraps the hash-pinned pip-tools environment under output/dependency-tools, compiles both Python locks with all-platform hashes, and runs supply-chain audits. Use `--dry-run` to preview registry changes.",
        (
            "python -m tools dependencies update --dry-run",
            "python -m tools dependencies update",
        ),
    ),
    CommandDoc(
        ("build", "standalone"),
        "build",
        "Build the static site into `output/standalone/` and write a build manifest.",
        "Exports the data the page reads (see `build data`) when its Python sources have changed, runs `vite build`, and records source provenance in `build-manifest.json`.",
        ("python -m tools build standalone",),
    ),
    CommandDoc(
        ("build", "data"),
        "build",
        "Export the bootstrap catalog and every tiling into `output/app-data/`.",
        "Python builds and verifies the tilings; this writes them as data the browser runs, plus the catalog the page starts from. Vite serves the folder as its public directory, so run this before `npm run dev`. `--if-stale` skips the export when no Python source it depends on has changed.",
        ("python -m tools build data", "python -m tools build data --if-stale"),
    ),
    CommandDoc(
        ("build", "bundle-size"),
        "build",
        "Check standalone bundle budgets and emit optional JSON or text reports.",
        "Runs the standalone bundle budget gate against `output/standalone/` and reports raw and gzip deltas when given a prior JSON manifest. Guarded recalibration requires both a baseline and explicit `--recalibrate-category` values; it refuses meaningful total growth unless `--allow-total-growth` is intentional.",
        (
            "python -m tools build bundle-size",
            "python -m tools build bundle-size --format json",
            "python -m tools build bundle-size --baseline output/bundle-size/standalone-bundle-size.txt.json",
            "python -m tools build bundle-size --baseline baseline.json --recalibrate-category js-runtime --recalibrate-category js-async",
        ),
    ),
    CommandDoc(
        ("rules", "review"),
        "rules",
        "Render selected generations for one rule, topology, and seed.",
        "Backend-only rule troubleshooting helper that writes per-generation PNG frames, a montage, and a JSON summary with state counts, changed-cell counts, and live-cell bounds. Supports binary seeds, named geometric patterns, cells-by-id JSON, and square or hex Whirlpool presets.",
        (
            "python -m tools rules review --rule whirlpool --preset anchored-source-vortex --generations 0,5,15,30",
            "python -m tools rules review --rule hexwhirlpool --geometry hex --preset centered-rotor --generations 0,5,15,30",
            "python -m tools rules review --rule conway --pattern glider --width 40 --height 30",
        ),
    ),
    CommandDoc(
        ("tilings", "validate"),
        "tilings",
        "Run geometry/topology validation across catalog tilings.",
        "Traverses every registered mixed and aperiodic catalog geometry and performs cheap sanity validation for topology structure, adjacency, holes, and edge multiplicity.",
        ("python -m tools tilings validate",),
    ),
    CommandDoc(
        ("tilings", "verify"),
        "tilings",
        "Run literature-backed reference verification across tiling families.",
        "Traverses the full registered catalog and applies stricter verification than `tilings validate`, including required reference specs, signatures, fixtures, and connectivity invariants.",
        ("python -m tools tilings verify",),
    ),
    CommandDoc(
        ("tilings", "report"),
        "tilings",
        "Report per-family verification strength in summary, detail, or JSON format.",
        "Aggregates implementation contracts, fixture coverage, and live verification results.",
        (
            "python -m tools tilings report",
            "python -m tools tilings report --format detail",
        ),
    ),
    CommandDoc(
        ("tilings", "preview"),
        "tilings",
        "Generate preview polygon data for the tiling picker.",
        "Supports periodic and aperiodic preview generation and discovery via `--list`. "
        "Aperiodic families require the `--aperiodic` flag (the default mode reads "
        "periodic-face descriptors).",
        (
            "python -m tools tilings preview --list",
            "python -m tools tilings preview --geometry kisrhombille",
            "python -m tools tilings preview --aperiodic --geometry hat-monotile --write",
        ),
    ),
    CommandDoc(
        ("tilings", "sketch"),
        "tilings",
        "Sketch and validate a candidate periodic tiling without wiring it into the catalog.",
        "Builds a patch from a sketch file, reports topology/geometry issues, and can emit SVG/JSON/reference-spec outputs.",
        (
            "python -m tools tilings sketch tools/sketch_examples/triangular_square_2uniform.py",
            "python -m tools tilings sketch path/to/sketch.py --svg out.svg --json out.json",
        ),
    ),
    CommandDoc(
        ("tilings", "neighbors"),
        "tilings",
        "Report which periodic tilings have the same neighbors, or whether a sketch adds new ones.",
        "Compares the whole repeating pattern of cells, contacts, and corners, mirrored or not, so the answer is exact. Tilings with the same neighbors are one tiling to a rule that counts them. Also lists duals. Run it on a sketch before installing it.",
        (
            "python -m tools tilings neighbors",
            "python -m tools tilings neighbors path/to/sketch.py",
        ),
    ),
    CommandDoc(
        ("tilings", "inspect-svg"),
        "tilings",
        "Inspect polygon geometry and translation candidates in a reference SVG.",
        "Classifies straight-sided polygons, reports repeated center translations, and can emit a normalized editable sketch starter.",
        (
            "python -m tools tilings inspect-svg reference.svg",
            "python -m tools tilings inspect-svg reference.svg --sketch-output output/starter.py",
        ),
    ),
    CommandDoc(
        ("tilings", "add-periodic"),
        "tilings",
        "Install a validated periodic sketch across catalog and generated surfaces.",
        "Writes the descriptor, reference spec, permanent sketch, and authoritative per-tiling metadata, then regenerates the server aggregate, palette, preview, bootstrap fixture, and budget headroom as one rollback-safe operation. Supports --dry-run, --check, and --reconcile.",
        (
            "python -m tools tilings add-periodic sketch.py --source-url https://example.org/reference.svg --picker-order 250 --dry-run",
            "python -m tools tilings add-periodic sketch.py --source-url https://example.org/reference.svg --picker-order 250 --reconcile",
            "python -m tools tilings add-periodic tools/sketch_examples/example.py --check",
        ),
    ),
    CommandDoc(
        ("tilings", "regenerate-catalog"),
        "tilings",
        "Rebuild every periodic catalog surface after rebases.",
        "Validates one-to-one descriptor, metadata, and reference-spec discovery, then deterministically rebuilds the server aggregate, palettes, previews, standalone bootstrap metadata, and bootstrap bundle-budget headroom while preserving handwritten reference specs.",
        (
            "python -m tools tilings regenerate-catalog --dry-run",
            "python -m tools tilings regenerate-catalog",
            "python -m tools tilings regenerate-catalog --check",
        ),
    ),
    CommandDoc(
        ("tilings", "scaffold-aperiodic"),
        "tilings",
        "Scaffold the boilerplate for a new aperiodic tiling family.",
        "Creates the generator skeleton, reference spec, tests, and registry/manifest inserts before real geometry is implemented. The default skeleton targets the triangle-similarity framework; pass --wiring-only for a framework-neutral generator stub (no triangle-coupled test skeleton) when the family needs the baked-metatile or affine-substitution path instead.",
        (
            'python -m tools tilings scaffold-aperiodic --family-id widget-monotile --label "Widget Monotile" --kind widget --source-url https://example.org/widget',
            'python -m tools tilings scaffold-aperiodic --family-id widget-monotile --label "Widget Monotile" --kind widget --wiring-only',
        ),
    ),
    CommandDoc(
        ("tilings", "compare"),
        "tilings",
        "Compare one seed under one rule across many tilings.",
        "Maps a seed onto each topology through a canonical traversal (`bfs` rings by default), runs the same rule, and reports population, end-state classification, and a degenerate-seed guard. Supports `--rule`, `--traversal`, `--steps`, `--grid-size`, `--geometries`, and JSON output.",
        (
            "python -m tools tilings compare",
            'python -m tools tilings compare "01100 11000 01000" --rule conway --steps 80',
            "python -m tools tilings compare --geometries square,hex,kagome --format json",
        ),
    ),
    CommandDoc(
        ("fixtures", "reference"),
        "fixtures",
        "Regenerate or check literature reference fixtures.",
        "Supports `--check`, `--all`, targeted geometry/depth regeneration, and discovery with `--list-targets`.",
        (
            "python -m tools fixtures reference --all --mode both --check",
            "python -m tools fixtures reference --mode canonical --geometry pinwheel --depth 3",
        ),
    ),
    CommandDoc(
        ("bootstrap", "export"),
        "bootstrap",
        "Export the backend bootstrap payload to JSON.",
        "Writes topology catalog, rule metadata, and canonical defaults to a file for standalone/runtime consumers.",
        ("python -m tools bootstrap export frontend/test-fixtures/bootstrap-data.json",),
    ),
    CommandDoc(
        ("browser", "smoke-standalone"),
        "browser",
        "Run the standalone smoke test against a prebuilt bundle.",
        "Launches headless Chromium, waits for bootstrap readiness, and fails on unexpected startup errors.",
        (
            "python -m tools browser smoke-standalone",
            "python -m tools browser smoke-standalone --format json --output output/standalone-smoke.json",
        ),
    ),
    CommandDoc(
        ("test", "e2e"),
        "test",
        "Run Playwright suites through the Python CLI, several browsers at a time.",
        "Use `--list-suites` to inspect suite names, `--suite` to run a specific suite, or `--jobs` to set how many browser workers run side by side (`--jobs 1` for a plain serial run).",
        (
            "python -m tools test e2e --list-suites",
            "python -m tools test e2e --suite wall",
            "python -m tools test e2e --suite site --jobs 1",
        ),
    ),
    CommandDoc(
        ("test", "coverage"),
        "test",
        "Run backend coverage for the unit suite.",
        "Mirrors the CI coverage flow and supports XML/HTML outputs plus `--fail-under`.",
        (
            "python -m tools test coverage",
            "python -m tools test coverage --fail-under 80",
        ),
    ),
    CommandDoc(
        ("test", "playwright-suites"),
        "test",
        "Print the public Playwright suite manifest.",
        "Structured replacement for the old manifest-print helper.",
        (
            "python -m tools test playwright-suites",
            "python -m tools test playwright-suites --format names",
        ),
    ),
    CommandDoc(
        ("test", "standalone-build-status"),
        "test",
        "Print standalone build freshness and provenance status.",
        "Reports whether `output/standalone/` is current for the browser suites.",
        (
            "python -m tools test standalone-build-status",
            "python -m tools test standalone-build-status --format summary",
        ),
    ),
    CommandDoc(
        ("security", "privacy"),
        "security",
        "Scan tracked repo files for personal-information leaks.",
        "Supports pre-commit filename arguments or full-repo mode with `--all-files`.",
        (
            "python -m tools security privacy --all-files",
            "python -m tools security privacy README.md docs/TOOLS.md",
        ),
    ),
    CommandDoc(
        ("security", "secrets"),
        "security",
        "Run `detect-secrets` against changed files or the full tracked repo.",
        "Wrapper around the repo baseline with the same changed-file/full-repo split used in pre-commit.",
        ("python -m tools security secrets --baseline .secrets.baseline --all-files",),
    ),
    CommandDoc(
        ("security", "supply-chain"),
        "security",
        "Run the combined Python and npm supply-chain audit.",
        "Runs `pip-audit` plus `npm audit` and can emit summary or JSON findings.",
        (
            "python -m tools security supply-chain",
            "python -m tools security supply-chain --severity moderate --format json",
        ),
    ),
    CommandDoc(
        ("perf", "bench"),
        "perf",
        "Run engine microbenchmarks across representative rule/topology scenarios.",
        "Benchmarks the optimized engine path against a reference-style helper path.",
        ("python -m tools perf bench",),
    ),
    CommandDoc(
        ("repo", "dead-code"),
        "repo",
        "Audit Python sources for actionable dead code.",
        "Runs Vulture across the full Python surface and suppresses only repository-aware dynamic contracts such as TypedDict members, Protocol signatures, reflected names, and framework-owned assignments.",
        (
            "python -m tools repo dead-code",
            "python -m tools repo dead-code --show-suppressed",
        ),
    ),
    CommandDoc(
        ("repo", "python-style"),
        "repo",
        "Run repo-owned Ruff style commands for Python sources.",
        "Supports `check`, `format-check`, and `format` over the repo Python surface.",
        (
            "python -m tools repo python-style check",
            "python -m tools repo python-style format-check",
        ),
    ),
    CommandDoc(
        ("repo", "tools-docs"),
        "repo",
        "Generate or check `docs/TOOLS.md` from the CLI registry.",
        "Use `--check` in tests/CI and `--write` when intentionally refreshing the generated tools reference.",
        (
            "python -m tools repo tools-docs --check",
            "python -m tools repo tools-docs --write",
        ),
    ),
    CommandDoc(
        ("repo", "generated-check"),
        "repo",
        "Run freshness checks for generated repo-owned files.",
        "Umbrella check for generated surfaces that otherwise require separate commands: tools docs, the TypeScript application-command contract, bootstrap test fixture data, frontend topology fixtures, frontend fixture size limits, and reference fixtures. Focused commands remain available for targeted refreshes.",
        (
            "python -m tools repo generated-check",
            "python -m tools repo generated-check --only tools-docs",
        ),
    ),
    CommandDoc(
        ("repo", "release-check"),
        "repo",
        "Check release readiness before publishing and verify publication afterward.",
        "Guards the preview-release handoff so a merged release PR is not mistaken for a published GitHub tag/release. Use `--phase pre-publish` before tagging and `--phase post-publish` after creating the GitHub Release.",
        (
            "python -m tools repo release-check --version v0.4.0 --phase pre-publish",
            "python -m tools repo release-check --version v0.4.0 --phase post-publish",
        ),
    ),
)


COMMAND_INDEX: Final[dict[tuple[str, ...], CommandDoc]] = {doc.path: doc for doc in COMMANDS}


def command_doc(*path: str) -> CommandDoc:
    return COMMAND_INDEX[tuple(path)]
