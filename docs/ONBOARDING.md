# Onboarding

Decision tree for first-time contributors. Find the row that matches what you
want to do; follow the link.

| I want to... | Start here |
|---|---|
| **Run the app locally** | [§ Run locally](#run-locally) |
| **Try the topology library from Python** | [`examples/`](../examples/README.md) |
| **Add a new tiling family** | [`docs/ADDING_TOPOLOGIES.md`](ADDING_TOPOLOGIES.md) |
| **Add a new automaton rule** | [`docs/ADDING_RULES.md`](ADDING_RULES.md) |
| **Add a preset or pattern** | [`docs/ADDING_PRESETS_AND_PATTERNS.md`](ADDING_PRESETS_AND_PATTERNS.md) |
| **Verify a tiling against a literature spec** | [`examples/verify_against_spec.py`](../examples/verify_against_spec.py) + [`docs/TILING_VERIFICATION_STATUS.md`](TILING_VERIFICATION_STATUS.md) |
| **Understand the design choices** | [`docs/DESIGN.md`](DESIGN.md) |
| **Understand the architecture** | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |
| **Find a specific file** | [`docs/CODE_MAP.md`](CODE_MAP.md) |
| **Run / debug tests** | [`docs/TESTING.md`](TESTING.md) |
| **Fix a stuck or failing dependency PR** | [`docs/MAINTENANCE.md` § Routine Upkeep](MAINTENANCE.md#routine-upkeep) |
| **Maintain the repo (releases, fixtures, CI)** | [`docs/MAINTENANCE.md`](MAINTENANCE.md) |

The rest of this document gives the shortest possible path through each of
the most common scenarios.

---

## Run locally

Use the exact Python and Node releases recorded in [`.python-version`](../.python-version)
and [`.node-version`](../.node-version) (mirrored in [`.nvmrc`](../.nvmrc)). A Node version
manager helps, because the dependency tools reject any other Node version. Windows, Linux,
and WSL all work, but do not mix them: in WSL, install both runtimes inside WSL. From the
repo root:

```
# one-time setup
python -m venv .venv
.venv\Scripts\Activate.ps1                   # Windows PowerShell
# WSL/Linux, use: source .venv/bin/activate
pip install -r requirements-dev.txt
npm ci
git config core.hooksPath .githooks          # enable the commit and push hooks

# every time
npm run dev                                  # export the tilings if stale, then start Vite
```

`npm run dev` prints the local address. It re-exports the tilings only when a
Python source they come from has changed; `npm run build` builds the whole site
into `output/standalone/`, and `npm run preview` serves it.

Keep the virtual environment active when running checks; `npm run check:python`
otherwise reports that `vulture` is not installed. Each extra git worktree needs its
own `npm ci`: the build and bundle-size check fail with `MODULE_NOT_FOUND`
without it.

Want to skip the setup and just see the app? Open the
[live standalone demo](https://grgs.github.io/cellular-automaton-lab/).

## Use the topology library from Python

The catalog of 108 tilings and the simulation engine work as a plain Python
library; you don't need the frontend to drive them.

```python
from backend.simulation.topology import build_topology, board_from_cells_by_id
from backend.simulation.engine import SimulationEngine
from backend.rules import ConwayLifeRule

# any catalog geometry works the same way -- "hex", "pinwheel", "shield", ...
board = board_from_cells_by_id("square", width=5, height=5,
                                cells_by_id={"c:1:2": 1, "c:2:2": 1, "c:3:2": 1})

engine = SimulationEngine()
rule = ConwayLifeRule()
for _ in range(10):
    board = engine.step_board(board, rule)
print(sum(board.cell_states), "live cells")
```

Every script in [`examples/`](../examples/README.md) is a complete,
self-contained variation of this pattern. Read those first if you want to
poke at one specific subsystem (geometry, simulation, verification,
rendering) in isolation.

## Add a new tiling family

After recent refactoring this is roughly a 5-file change. The walkthrough is
[`docs/ADDING_TOPOLOGIES.md`](ADDING_TOPOLOGIES.md). High-level shape:

1. Generator: `backend/simulation/aperiodic_<family>.py` (or extend an
   existing one) -- pure function from depth to cell records.
2. Manifest entry: `backend/simulation/aperiodic_family_manifest.py`.
3. Registry: `backend/simulation/aperiodic_registry.py` -- wire the generator
   to the geometry key.
4. Reference spec: a file in `backend/simulation/reference_specs/aperiodic/`
   -- depth/kind expectations + literature URLs.
5. Palette entry: `frontend/canvas/family-dead-palette-manifest.json`.

Then regenerate fixtures + bootstrap data:

```powershell
python -m tools fixtures reference --mode canonical --geometry <name> --depth 1
python -m tools fixtures reference --mode canonical --geometry <name> --depth 3
python -m tools bootstrap export frontend/test-fixtures/bootstrap-data.json
python -m tools tilings preview --aperiodic --geometry <name> --write
```

Final check: `python -m tools tilings validate`, `python -m tools tilings verify`, and
`python -m pytest -q tests/unit/test_wall_engine_parity.py`, which covers the new
tiling in the browser.

## Add a new automaton rule

Most rules subclass `backend.rules.base.AutomatonRule` and implement
`next_state(ctx) -> int`. The walkthrough is in
[`docs/ADDING_RULES.md`](ADDING_RULES.md); examples in `backend/rules/conway.py`
and `backend/rules/hexlife.py` are the closest reference. The browser has its own
copy of each rule in `frontend/standalone/wall-engine.ts`; port the rule there and
keep `tests/unit/test_wall_engine_parity.py` passing, or the wall will not offer it.

## Run tests

| | Command |
|---|---|
| Backend unit tests | `python -m pytest tests/unit -n auto` |
| Browser engine parity | `python -m pytest tests/unit/test_wall_engine_parity.py` |
| Frontend unit tests | `npm run test:frontend` |
| Frontend lint suite | `npm run lint:frontend` |
| Local documentation links and anchors | `npm run check:doc-links` |
| Mypy | `npm run typecheck:python` |
| Python lint + format + mypy (one shot) | `npm run check:python` |
| Full reference verification | `python -m tools tilings verify` |
| Tiling validation | `python -m tools tilings validate` |
| Playwright (browser) | `npm run test:e2e:playwright` |

[`docs/TESTING.md`](TESTING.md) covers the per-suite conventions in detail.

## What I shouldn't do unless I've read more

- **Don't edit the bootstrap-data.json directly** -- it's generated; regenerate
  with `python -m tools bootstrap export frontend/test-fixtures/bootstrap-data.json`.
- **Don't edit the canonical reference fixtures by hand** -- same; use
  `python -m tools fixtures reference`.
- **Don't promote an aperiodic family out of `Experimental` without manual
  visual review** against an independent published reference.
  `socolar-hexagonal` is currently gated this way; see
  [`docs/TILING_KNOWN_DEVIATIONS.md`](TILING_KNOWN_DEVIATIONS.md).

## Asking for more

- [`docs/CODE_QUALITY_ROADMAP.md`](CODE_QUALITY_ROADMAP.md) -- what *not* to
  refactor (and why) plus current cleanup priorities.
- [`docs/TILING_KNOWN_DEVIATIONS.md`](TILING_KNOWN_DEVIATIONS.md) -- where the
  app intentionally falls short of the strongest literature target.
- [`TODO.md`](../TODO.md) -- active product / release follow-up.
