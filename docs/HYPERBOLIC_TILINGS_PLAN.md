# Plan: hyperbolic tilings

Goal: tilings that cannot exist on a flat page, shown as a round disk, running the same rules as every other board. {7,3} means seven-sided tiles, three at each corner. All of it is built.

## What was measured (rough scripts, 60 random starts each, Life B2/S23)
- Boards grow fast. {7,3} has 1, 8, 29, 85, 232 and 617 tiles after 0 to 5 rings, and more than half are in the outer ring.
- Tiles shrink fast. On a disk 450 pixels wide, the smallest tiles of {7,3} are about 6 pixels at ring 4 and 2 at ring 5.
- So the edge matters. On a 4-ring {7,3} it changed the middle in 58 of 60 runs, typically by generation 9.
- {7,3} and {8,3} usually stay active. {5,4}, {4,5}, {3,7} and {6,4} die or settle, unless corner neighbors count.

## Order of work
1. **Done: {7,3} on the wall, one PR.** Build it ring by ring in exact arithmetic. Neighbors come from the construction, never from rounded positions.
   - Reuse the route the aperiodic tilings take: rings take the place of patch depth, with one data file per size. Usual size: 4 rings.
   - Show the whole disk. Today a board is cropped to a filled rectangle, which would hide the rim.
   - Fix what assumes tiles of similar size: outline width, finding the tile under the pointer, line and rectangle painting, small pictures.
2. **Done: settle the drawing.** Straight sides. They leave no gaps, and the middle tiles look right with them.
3. **Done: {8,3}, {5,4}, {4,5} and {3,7}, one PR.** Same builder, new numbers. In the Inspector, the last three say that they are livelier with corner neighbors on: of 60 random starts on each usual board, all stay active with corners, and none without.
4. **Done: a featured wall**, "One side more". A wave from one cell shows the difference best: its ring gains 6 tiles a step on hexagons, and grows about threefold on {7,3} and fourfold on {8,3}. Life runs differ too, but mostly because of neighbor counts and the rim.

## How each one is proven right
- Every inner corner has the right number of tiles, every inner tile the right number of neighbors, and no tile appears twice.
- Tiles per ring match a published count or formula, and the neighbor map matches a published picture. Neither may come from the builder.
- {3,7} must be the dual of {7,3}, and {4,5} the dual of {5,4}.
- The usual checks, plus a look at the picker, wall, All tilings and an enlarged board, in light, dark and phone layouts.

## Risks
- The flat-plane checks (equal side lengths, repeating blocks) do not apply, so this group needs checks of its own, not switched-off ones.
- Some rules use directions on the page. Only Outward Whirlpool does, and it runs on {7,3}: every tile inside the last ring has neighbors farther out and on both sides.

## Decisions
- **The edge.** A plain edge, as on the aperiodic boards, with a note beside the enlarged board and in the Inspector. Each hidden extra ring of {7,3} would only delay the effect, and multiplies the tiles by about 2.6.
- **Name.** A "Hyperbolic" picker group, with labels such as "Heptagons {7,3}".
- **Later, maybe:** a closed board with no edge, such as the Klein quartic (24 heptagons). It is small, but nothing is cut off.

Not included: moving around the disk, and hyperbolic tilings with mixed tiles.
