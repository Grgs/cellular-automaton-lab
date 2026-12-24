# Plan: hyperbolic tilings

Goal: tilings that cannot exist on a flat page, shown as a round disk, running the same rules as every other board. {7,3} means seven-sided tiles, three at each corner. Nothing here is built yet.

## What was measured (rough scripts, 60 random starts each, Life B2/S23)
- Boards grow fast. {7,3} has 1, 8, 29, 85, 232 and 617 tiles after 0 to 5 rings, and more than half are in the outer ring.
- Tiles shrink fast. On a disk 450 pixels wide, the smallest tiles of {7,3} are about 6 pixels at ring 4 and 2 at ring 5.
- So the edge matters. On a 4-ring {7,3} it changed the middle in 58 of 60 runs, typically by generation 9.
- {7,3} and {8,3} usually stay active. {5,4}, {4,5}, {3,7} and {6,4} die or settle, unless corner neighbors count.

## Order of work
1. **{7,3} on the wall, one PR.** Build it ring by ring in exact arithmetic. Neighbors come from the construction, never from rounded positions.
   - Reuse the route the aperiodic tilings take: rings take the place of patch depth, with one data file per size. Usual size: 4 rings.
   - Show the whole disk. Today a board is cropped to a filled rectangle, which would hide the rim.
   - Fix what assumes tiles of similar size: outline width, finding the tile under the pointer, line and rectangle painting, small pictures.
2. **Look at it, then settle the drawing.** Straight sides first, since they leave no gaps. Curved sides only if the middle tiles look wrong.
3. **{8,3}, {5,4}, {4,5} and {3,7}, one PR.** Same builder, new numbers. The last three say that they are livelier with corner neighbors on.
4. **A featured wall**, one rule on flat and hyperbolic boards, only if a run shows a real difference.

## How each one is proven right
- Every inner corner has the right number of tiles, every inner tile the right number of neighbors, and no tile appears twice.
- Tiles per ring match a published count or formula, and the neighbor map matches a published picture. Neither may come from the builder.
- {3,7} must be the dual of {7,3}, and {4,5} the dual of {5,4}.
- The usual checks, plus a look at the picker, wall, All tilings and an enlarged board, in light, dark and phone layouts.

## Risks
- The flat-plane checks (equal side lengths, repeating blocks) do not apply, so this group needs checks of its own, not switched-off ones.
- Some rules use directions on the page. Test each, and list any that make no sense here.

## Open decisions
- **The edge.** Suggested: a plain edge, as on the aperiodic boards, with a note on the board. Each hidden extra ring of {7,3} would only delay the effect, and multiplies the tiles by about 2.6.
- **Name.** Suggested: a "Hyperbolic" picker group, with labels such as "Heptagons {7,3}".
- **Later, maybe:** a closed board with no edge, such as the Klein quartic (24 heptagons). It is small, but nothing is cut off.

Not included: moving around the disk, and hyperbolic tilings with mixed tiles.
