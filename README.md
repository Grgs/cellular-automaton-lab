<p align="center">
  <img src="frontend/favicon.svg" width="92" alt="Cellular Automaton Lab icon">
</p>

<h1 align="center">Cellular Automaton Lab</h1>

<p align="center"><strong>Explore one cellular automaton across regular, periodic, and aperiodic tilings.</strong></p>

<p align="center">
  <a href="https://grgs.github.io/cellular-automaton-lab/"><strong>Try the live demo</strong></a>
  · <a href="docs/ONBOARDING.md">Get started</a>
  · <a href="docs/README.md">Documentation</a>
</p>

<p align="center">
  <a href="https://github.com/Grgs/cellular-automaton-lab/actions/workflows/ci.yml"><img src="https://github.com/Grgs/cellular-automaton-lab/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
  <a href="https://github.com/Grgs/cellular-automaton-lab/releases/latest"><img src="https://img.shields.io/github/v/release/Grgs/cellular-automaton-lab?label=release" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/Grgs/cellular-automaton-lab" alt="MIT license"></a>
</p>

Cellular Automaton Lab is a browser-based playground built around topology-first boards. The same wall, rule protocol, painting tools, and sparse pattern format work across classic lattices, mixed periodic tilings, and finite aperiodic patches.

![One seed and rule evolving in lockstep across Square, Kagome, Penrose P3, and Hat boards](docs/images/readme-wall-hero.png)

## One rule. Many neighborhoods.

| Compare | Explore | Extend |
|:--|:--|:--|
| Run one seed on several tilings in lockstep, then inspect how their populations diverge. | Move through 103 shipped tiling families, from square and hex grids to Penrose, Pinwheel, Hat, Turtle, and Spectre patches, and five tilings of the hyperbolic plane. | Add rules and topologies behind one shared `next_state(ctx)` protocol instead of building a new simulator for every lattice. |

### Highlights

- a comparison wall with synchronized playback, speaker view, drawing on any running board, saved runs, and portable run links
- 103 tiling families: 3 regular grids, 63 periodic mixed tilings, 32 aperiodic patches, and 5 hyperbolic tilings
- 15 built-in Life-like, mixed-tiling, excitable, and signal rules
- painting on any board with pen, line, box, and fill, with undo/redo, presets, and pattern files
- sparse patterns keyed by stable topology cell IDs
- a static site: Python builds the tilings ahead of time, and the browser runs every board

## Compare more than pictures

**All tilings** runs the wall's rule and seed on every tiling at once and sorts them by what becomes of the pattern: it keeps changing, leaves the view, settles, or dies out. Click a tiling to look closer at its run, or its **+** to put it on the wall.

![The All tilings view: one R-pentomino on every tiling, grouped by how each run ends](docs/images/readme-all-tilings.png)

## Explore the Lab

[![The Lab: the wall with a Square board enlarged and its painting tools out](docs/images/readme-lab.png)](docs/images/readme-lab.png)

Enlarge any board of the wall to draw on it with lines, boxes, fills, and the rule's states, then zoom in, inspect a cell, or share the board. The board picker's searchable thumbnails make the large tiling catalog approachable.

## Three good first runs

1. **Compare a wave.** Open the [live demo](https://grgs.github.io/cellular-automaton-lab/), press **Play**, and watch the featured R-pentomino bend around four different neighborhoods. The **Wall** menu in the bar has more ready-made walls, such as rotational symmetry and aperiodic monotiles.
2. **Edit a mixed tiling.** Add Kagome to the wall, click its name to enlarge it, choose **Kagome Life** as the rule, and draw. **Inspect** names a cell and counts its live neighbors.
3. **Explore an aperiodic patch.** Put Penrose P3, Pinwheel, Spectre, or Taylor-Socolar on the wall, enlarge it, and zoom in while it runs.

For the Lab, drawing on boards, saved runs, and routing, see the [comparison wall guide](docs/COMPARISON_WALL.md).

## How it works

- Rules evaluate cells through a neighbor context rather than direct grid indexing.
- Python builds every tiling and defines every rule; at build time it exports each tiling's cells and neighbors.
- The browser downloads the tilings on the wall and steps the boards itself, held to the Python rules by a parity test.
- Regular, mixed periodic, and aperiodic boards share the same rule protocol and painting tools.
- Pattern files store sparse `cells_by_id` payloads instead of dense grid-only formats.

Read [Design](docs/DESIGN.md) for the choices and tradeoffs behind the app,
[Architecture](docs/ARCHITECTURE.md) for current runtime boundaries, or the
[Code map](docs/CODE_MAP.md) for file-level navigation.

## Quick start

You need Python 3.13+ and Node 22+. From the repository root:

```console
python -m pip install -r requirements-dev.txt
npm install
npm run dev
```

Python exports the tilings, then Vite prints the local address to open. `npm run build` builds the static site into `output/standalone/`. For virtual-environment setup and test commands, follow [Onboarding](docs/ONBOARDING.md).

## Documentation

| Goal | Start here |
|:--|:--|
| Use the comparison wall | [Comparison wall guide](docs/COMPARISON_WALL.md) |
| Find the right setup or test command | [Onboarding](docs/ONBOARDING.md) · [Testing changes](docs/TESTING_CHANGES.md) |
| Understand why the system is designed this way | [Design](docs/DESIGN.md) |
| Understand the current implementation | [Architecture](docs/ARCHITECTURE.md) · [Code map](docs/CODE_MAP.md) |
| Add a rule, topology, or preset | [Adding rules](docs/ADDING_RULES.md) · [Adding topologies](docs/ADDING_TOPOLOGIES.md) · [Adding presets](docs/ADDING_PRESETS_AND_PATTERNS.md) |
| Use the Python subsystems directly | [Runnable examples](examples/README.md) |
| Contribute | [Contributing guide](CONTRIBUTING.md) |

## Preview status

The latest tagged public release is the `v0.6.0` preview. The project is ready
for evaluation, local experimentation, and contribution, but it does not promise
long-term API or feature stability yet.

- Releases ship as tagged source, the GitHub Pages standalone demo, and local source checkout; there is no npm or PyPI package yet.
- The site needs an HTTP origin, but no server code or runtime CDN.
- Mathematical and rendering qualifications are tracked in [Tiling known deviations](docs/TILING_KNOWN_DEVIATIONS.md); active follow-up work lives in [TODO.md](TODO.md).

Cellular Automaton Lab is available under the [MIT License](LICENSE).
