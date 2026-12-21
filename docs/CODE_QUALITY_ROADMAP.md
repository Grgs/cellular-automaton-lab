# Code Quality Roadmap

This document tracks the current structural work that would most improve long-term maintainability. Completed cleanup belongs in [CHANGELOG.md](../CHANGELOG.md), while concrete product and release follow-up lives in [TODO.md](../TODO.md).

## Current State

The app now has clear runtime boundaries:

- Python builds the tilings and defines the rules, at build time only
- the browser runs every board, held to Python by a parity test
- topology catalog data is exported as the page's bootstrap catalog
- validation and literature verification are separate concepts
- interaction behavior is covered by unit tests and browser tests

Recent cleanup also split several former pressure points:

- pointer gestures now flow through explicit session modules
- canvas transient overlays have their own state and renderer
- drawer sections are built through section-owned model builders
- aperiodic implementation contracts are surfaced through backend-owned metadata
- literature-reference specs and verification are split into focused packages
- shared polygon adapter behavior lives in one frontend path
- backend/frontend payload drift is guarded by contract tests
- Playwright suite selection is centralized through the npm runner

## Cleanup Principles

- Keep state ownership explicit. Wall state, the address, and browser storage should not blur together.
- Preserve plan/runtime splits. Pure planning code should remain testable without DOM or timers.
- Prefer small subsystem-owned constants and helpers over global configuration dumps.
- Do not hide mathematically weak tiling implementations behind stronger UI or verification wording.
- Browser tests should validate browser behavior only. Logic that can be proven in unit tests should stay out of Playwright.
- Every new interaction mode should flow through the gesture-session model.

## Active Priorities

### 1. Experimental Aperiodic Promotion

The repo exposes per-family implementation contracts. `socolar-hexagonal`
currently remains in the `Experimental` picker group pending independent manual
visual review of its cut-and-project implementation.

Next action:

- Complete and record that review before changing its picker group.
- Keep product status, verification status, and known-deviation docs aligned in the same change.

### 2. Verification Report Consumption

`tools/report_tiling_verification_strength.py` can already produce detailed and JSON output, but there is no current consumer for a CI artifact.

Next action:

- Publish the report as a CI artifact only when there is a reviewer, release, or dashboard workflow that uses it.
- Until then, keep it as an on-demand maintainer diagnostic.

### 3. Wall Panel Growth Control (watch only)

`frontend/compare/compare-panel-content.ts` composes the wall from focused modules, but it is the largest module in the frontend. When a feature adds to it, move that feature's state and DOM into a module of its own beside it, as the board actions, paint tools, and saved runs already are.

## Completed Cleanup

The following roadmap items are considered done and should not be reopened without a new concrete problem:

- gesture and selection session split
- canvas transient overlay state and renderer split
- drawer inspector extraction and section-owned model builders
- aperiodic implementation contract layer
- literature-reference verifier/spec package split
- shared polygon adapter common path
- backend/frontend payload contract guard
- centralized Playwright suite manifest and npm runner path
- same-origin standalone packaging for the pinned Pyodide runtime
- transport-neutral application commands shared by Flask and Pyodide
- structured public-error parity across HTTP and worker adapters
- full Python lint/format coverage for `backend/`, `tests/`, and `tools/`
- static site: Python at build time only; the Flask server, Pyodide, and the old editor removed
- full frontend oxlint/Prettier coverage for authored frontend sources and frontend build scripts

## Do Not Do Yet

- Do not centralize all constants into one global config file.
- Do not rewrite the wall panel's composition without a concrete ownership problem that the existing splits cannot handle.
- Do not replace Playwright coverage with unit tests for flows that genuinely require DOM, pointer input, or browser storage.
