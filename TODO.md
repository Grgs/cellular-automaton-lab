# TODO

Active work. Completed work lives in [CHANGELOG.md](CHANGELOG.md).

## Public Release Follow-up

The `v0.7.0` public preview is the latest tagged release. Keep this section for
follow-up work that affects future preview releases or the published site.

### Current preview limitations

- Keep finite-sample verifier boundaries and exact-path render tolerances documented in the known-deviation notes until stronger verification replaces them.
- Remove the Pillow `CVE-2026-137940` waiver from `WAIVED_PIP_VULNS` in [tools/run_supply_chain_audit.py](tools/run_supply_chain_audit.py) once a fixed Pillow release can be installed.

### Future release follow-up

- Check the landing page and the wall on an Android phone, and in Firefox and desktop Safari. An iPhone has been tried.
- Add an automated post-deploy GitHub Pages smoke check if the preview release cadence becomes regular; the manual smoke routine and pre/post release publication guard now live in [docs/MAINTENANCE.md](docs/MAINTENANCE.md#public-release-process).
- Revisit whether the verification-strength JSON report should become a CI artifact once there is a concrete consumer for it.

## Endless For Never-Repeating Tilings

**Endless** works on tilings that repeat. These 11 never repeat, so their tiles have to
be worked out as the view reaches them. Take them one at a time, in this order, and
remove each when it is done. Kaleidoscope stays unavailable on them.

Each tiling needs three things anywhere on the plane: the tiles in a view, the neighbors
of a tile, and a name for each tile that never changes, for links and refreshes. The
board of today has to stay a part of the plane, so that saved drawings still fit. Check
each against a larger patch from Python.

Those whose tiles are computed directly at any place are done: Penrose P3, the 7-, 9-,
11-, 12-, and 13-fold rhombs, and Socolar (hexagon-square-rhomb). With them came the shared
part, a `TileSource` ([wall-plane.ts](frontend/standalone/wall-plane.ts)) that the endless
view asks in place of the repeated block.

So are those whose large tiles split into smaller ones while larger patches keep every
tile in place: Ammann-Beenker, Goodman-Strauss 7-Fold, Harriss 9-Fold, Binary Rhombs,
Ammann A2, Ammann A4, Equithirds, Conch, Tuebingen Triangle, Taylor-Socolar, Schlottmann
Square-Triangle, Penrose P2 Kite-Dart, Robinson Triangles, Penrose P1, Danzer 7-Fold,
and Ammann A3. With them came the shared way from huge tiles down to those in view
([wall-splits.ts](frontend/standalone/wall-splits.ts)). It works with places as x and y or as
whole steps, with growth that also turns or mirrors, and with tiles that bend inward or meet
along only a part of a side. It expects tiles around the middle that are there again after
every split; where that takes several steps of the rule, as in Ammann A2, those make one split.
Where neighboring large tiles share pieces, as in Schlottmann Square-Triangle, the generator
has to give each piece to only one of them.
Where large tiles are made of whole halves of small ones, as in Penrose P2, split the halves
and let one of each pair stand for the tile.
Where growing moves and turns the middle of the board, as in Penrose P1, turn it back in each
split and give the `shift` that moves it back. Boards of each depth then stay where they are.
Where it is only turned, as in Danzer 7-Fold, no `shift` is needed, but each depth has its own
`start`.
Where the seed comes back turned and in another place, as in Ammann A3, do both. To find out,
look for the seed, turned every way, among the tiles it grows into. One tile is enough as the
`start`: the one that holds the point that stays.

In the rest, large tiles split into smaller ones too, but larger patches move some or all tiles.
Find out first how the board of today lies in a larger patch.

- Girih
- Shield
- Chair
- L-Tetromino and P-Pentomino, which share a generator
- Sphinx, with its two paired versions
- Pinwheel and Pinwheel 2-1, which share a generator
- Hat, then Turtle, which is built from it; their cells are numbered in order, so they also need names that depend on the place
- Spectre

## Later

- Fill the remaining tiling gaps, in this order:
  - The square Fibonacci tiling, whose neighbor graph is an ordinary square grid.
  - More of the 3-uniform tilings. Nine of the 61 are here, chosen for a neighbor mix unlike the others. The exact coordinates of the rest are [published](https://chequesoto.info/tilings.html).
- Revisit `pinwheel` verification with stronger substitution-matrix and direct local-patch invariants, now that its contiguity is derived from exact segment-overlap neighbors on the exact-affine path.
- Explore larger-sample or quotient-surface periodic proofs if the current finite-sample verifier ever stops being discriminating enough for the catalog.
- Extend Shield decoration rendering beyond the current dead-state accenting if decoration metadata becomes authoritative across more visual states.

## Maybe

- Extend direct canonical patch fixtures to `chair` and `hat-monotile` only if there is a concrete need for more exactness than their metadata and local-reference coverage provides.
- Extend browser-visible rendering-bounds verification from geometry-level sanity into richer layout regression checks.
- Revisit Playwright runner/build coordination only if a second build target needs its own freshness checks; keep suite selection and site-build reuse centralized in the npm runner path.
