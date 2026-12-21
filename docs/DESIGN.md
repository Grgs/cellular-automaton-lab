# Design: One Engine, Many Neighborhoods, One Page

Status: current design narrative for the development branch. Last audited
against the implementation on December 20, 2026.

This document explains how the product problem leads to the current design. It
is a reasoning journey, not a claim about the chronological history of the
repository. For current subsystem structure, read
[ARCHITECTURE.md](ARCHITECTURE.md). For file and call-path navigation, read
[CODE_MAP.md](CODE_MAP.md).

## The Grid Is The First Limitation

A conventional cellular automaton often lets its storage representation define
its world. A cell is an array position; its neighbors are calculated from row
and column offsets; the rule is written with that grid in mind. This is simple
and efficient, but it makes the square grid part of the meaning of the
simulation.

Cellular Automaton Lab starts from a different product question: what happens
when the same rule or seed is placed on regular, periodic mixed, and aperiodic
neighborhoods?

That question rules out an engine built around one privileged array shape. In
this application, a topology defines the cells and their neighbor
relationships. Simulation state assigns values to those cells, and a rule
evaluates a cell through a shared `RuleContext`. Stable cell IDs and adjacency
are therefore model contracts, not rendering details.

This topology-first model gives the application its defining capability:
topology construction can vary without rewriting the simulation loop. It also
creates new obligations. Mixed tilings may attach meaning to cell kinds, and
aperiodic families may need specialized construction and verification. A rule
that depends on those properties must declare its compatibility rather than
quietly assuming a square neighborhood.

## One Meaning Of A Simulation

Making topology explicit solves the grid problem, but raises a more important
one. The topology builders are now part of the meaning of the simulation. Some
encode mathematical constructions; rules, seed placement, and comparison
calculations all depend on them.

The design keeps the meaning of every tiling in Python. Python defines each
tiling, builds every patch, derives adjacency, and defines every rule. These
are the correctness-sensitive parts, the ones checked against published
constructions, and they exist once.

## Running Where The Visitor Is

A public laboratory should be easy to publish and explore. Requiring every
visitor to install Python, or depending on a continuously operated server,
would make the experiment harder to share. The app is therefore a static site,
suitable for GitHub Pages.

Earlier versions ran the Python core in the browser with Pyodide, and also
behind a Flask server. Both kept one engine, but at a price: a large download
and a slow first start for every visitor, and two hosts whose lifecycles and
persistence differed. Once the product became the comparison wall, which runs
the same seed and rule on many tilings at once, that price bought little. What
the wall needs from Python is the tilings themselves, and those do not change
while a visitor watches.

So Python now runs only at build time. It exports each tiling as data: its
cells, their geometry, and their neighbors, for every patch depth the sizing
policy allows. The browser downloads the tilings a wall shows and steps the
boards itself. Stepping a rule over known neighbors is small, and it can be
checked exactly.

## One Meaning, Checked Twice

Stepping rules in TypeScript means a rule now has two implementations. That is
the cost this design accepts, and it is paid with a test rather than with
trust: a parity test runs the browser engine in Node and compares it with the
Python rules over every exported tiling and generation. A rule the browser has
no stepper for is not offered; a request the export cannot answer is refused
with a message. Nothing falls back to a second, different implementation.

The parity test is the contract between the two languages. A new rule, or a
change to one, lands in both places with the test passing, or it does not land.

## Who Owns What The Visitor Makes

With no server, everything the visitor makes lives in the browser and in the
address:

- a run link describes a wall: its tilings, seed, rule, and sizes
- a `share=` link carries one painted board
- saved runs, saved tiling sets, and preferences live in `localStorage`

Links are the portable format. They work on any device and need no account.
The browser keeps nothing else between visits.

## Expanding The Meaning Of Correct

Unusual topology introduces one final design pressure: “the program did not
crash” is a very weak definition of correctness.

A topology can have internally consistent polygons and adjacency while still
representing the wrong published construction. A mathematically sound finite
patch can still render badly, expose misleading metadata, or behave poorly in
the picker. The project therefore treats three claims separately:

1. **Geometric validity:** emitted geometry, IDs, and adjacency are internally
   sane.
2. **Literature faithfulness:** the construction satisfies falsifiable,
   source-backed expectations for its family.
3. **Visible quality:** the topology renders and interacts acceptably in the
   actual application.

The testing strategy mirrors those claims. Pure logic belongs in unit tests;
the browser engine against Python in parity tests; topology claims in
validators and reference checks; real DOM, storage, and page behavior in
Playwright against the built site.

This layered approach is not merely an optimization for test speed. It keeps a
green browser journey from being mistaken for mathematical evidence, and keeps
implementation-generated fixtures from being the only judge of the
implementation that generated them.

## The Current Bargain

The current design makes a deliberate set of trades:

- It accepts a second implementation of each rule, held to Python by a parity
  test, to run in the browser with no Python and no server.
- It accepts a download per tiling, up to about 2 MB (440 KB compressed) for the largest,
  in exchange for building nothing at run time.
- It accepts that the wall offers only rules the browser engine has, until each
  is ported with its parity test.
- It accepts explicit IDs, sparse state, and specialized builders rather than
  forcing mixed and aperiodic neighborhoods into dense rectangular arrays.
- It accepts that topology families have different proof strengths. Exact
  substitutions, exact-affine constructions, canonical finite patches, and
  documented deviations must not be presented as equivalent claims.
- During the preview release line, it accepts repository source and generated
  artifacts as the integration surface rather than promising a stable Python,
  npm, or plugin API.

These are costs of the product the project has chosen to build, not incidental
implementation details. They should be reconsidered if the product problem
changes.

## Open Design Questions

The following questions remain pressures to measure or decisions to make, not
compatibility promises:

- Should rules that need direction data, such as Whirlpool, be exported with
  that data, or computed in the browser from geometry?
- At what size would the per-tiling downloads call for a different format?
- Can more topology verification be derived from independent source data
  without mistaking generated fixtures for independent evidence?

An open question is deliberately not a promise. It records a pressure future
maintainers are likely to encounter and the assumptions that should be tested
before changing the design.

## Boundaries And Non-Goals

The current design does not attempt to provide:

- a stable public Python, npm, or plugin API during the preview release line
- multi-user collaboration or a server-side store
- cloud-synchronized preferences or an account system
- one generic construction or proof technique for every aperiodic family
- a site that works when opened directly with `file://`

These are boundaries, not declarations that the features can never exist. Each
would introduce a new product problem and should earn its own design journey.

## Decision Index

This index is the short reference view of the design. The narrative above is
the rationale.

| # | Durable decision | Practical implication |
|---|---|---|
| 1 | Topology is a first-class model. | Boards use stable cells and explicit adjacency; rules query `RuleContext` in Python and the same neighbors in the browser. |
| 2 | Python defines every tiling and rule. | Patches, adjacency, and rule definitions exist once, in Python, and are verified there. |
| 3 | Python runs only at build time. | The site is static; the browser downloads exported tilings and never runs Python. |
| 4 | The browser steps every board. | Any number of boards can run and be painted, with no session or runtime each. |
| 5 | A parity test holds the browser to Python. | A rule or export change lands with the test passing over every tiling and generation. |
| 6 | Unsupported requests are refused, not rerouted. | A rule without a browser stepper is not offered; a board the export cannot run says so. |
| 7 | Authored defaults and metadata have canonical sources. | The bootstrap catalog and the tilings are generated from the backend, not edited. |
| 8 | Links are the portable format. | Runs and boards travel in the address; the browser stores only saved runs, sets, and preferences. |
| 9 | Geometric validity, literature faithfulness, and visible quality are separate claims. | Each claim requires appropriate, independent evidence. |
| 10 | Tests are layered by the kind of confidence they provide. | Unit, parity, topology, and browser tests complement rather than replace one another. |

## Alternatives Rejected By The Current Design

**Run Python in the browser with Pyodide.** This kept one engine, and the app
did it until December 2026. Every visitor paid a large download and a slow
first start for a runtime that, on the wall, did little but step known
neighbors.

**Keep a Flask server beside the static site.** A second host doubled the
lifecycle, persistence, and contract work, for a mode few visitors could use.

**Build tilings in the browser.** This would make every tiling available at any
size without a download, but it would duplicate the patch builders, the part of
the codebase checked against published constructions.

**Store every board as a dense rectangular array.** Dense arrays are convenient
for square grids but do not naturally represent mixed faces or finite aperiodic
patches. Stable topology IDs and sparse state are more general, at the cost of
explicit indexing.

## Keeping This Document Current

Update this document when a change alters the product problem, where code runs,
a source-of-truth boundary, state ownership, a durable tradeoff, or an intended
design direction. Do not rewrite the narrative for implementation-only
movement; that belongs in [ARCHITECTURE.md](ARCHITECTURE.md) or
[CODE_MAP.md](CODE_MAP.md).

When adding a future direction, label it as intended or open rather than
describing it as current. When a direction is implemented, move its concrete
behavior into the narrative and decision index. If it is abandoned, remove it
or record the reason when future maintainers might otherwise propose it again.

Record completed work in [CHANGELOG.md](../CHANGELOG.md), active delivery work
in [TODO.md](../TODO.md), and structural cleanup priorities in
[CODE_QUALITY_ROADMAP.md](CODE_QUALITY_ROADMAP.md).
