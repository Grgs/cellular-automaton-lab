# Comparison Wall

The comparison wall is the app's landing view. It projects one shared seed and rule onto several tilings, then plays every result on one clock so differences in local neighborhood are easy to see.

Open the [standalone demo](https://grgs.github.io/cellular-automaton-lab/) or the address `npm run dev` prints. On a first visit, the wall autoplays a curated four-tiling demo, or rests on a lively frame when reduced motion is enabled. Later visits rest on that same frame, paused.

## Configure a run

The caption above the boards says what the wall shows, and holds the wall, rule, seed, tilings, and **Share**. Changing one rebuilds the wall by itself. The bar under the boards holds playback, speed, and **More**.

- The title is a menu of ready-made walls, each showing one idea: waves bending to the tiling (the first-visit demo), rotational symmetry, a wave on hexagons, heptagons, and octagons, aperiodic monotiles, one Life rule's texture on four grids, twin tilings that run alike, Conway's Life tuned to the square, and WireWorld sparks on a patch of wire. Choosing one plays it, with a line under the title on what to watch for; **‹** and **›** step through them, and so does scrolling over the wall, swiping up or down on it, or swiping sideways on the caption. If the boards do not all fit, they scroll to their end first. A wall of your own joins them as the last page until you leave the site. Scrolling does not leave a wall while one of its boards has your drawing, and in the Lab the wheel zooms instead. Once you change the rule, seed, or tilings, it reads **Your own**. To add one, see [config/featured-walls.json](../config/featured-walls.json).

- **Seed** chooses a named shape, or **Draw your own…**, which opens Setup at the bit-level seed pad. Under WireWorld it also offers **Wire**, one electron on a patch of wire, and drawing your own starts from that patch. A custom seed is a string: one digit per cell, outward from the center, with 0 for dead, 1 for live, and higher digits for a rule's other states.
- **Rule** lists the rules that run on every tiling. While a board is enlarged, it also offers that tiling's own rules, such as Kagome Life; choosing one leaves that board alone on the wall, undoably. WireWorld needs wires, which no seed shape has, so choosing it also changes the seed to **Wire**, unless you have drawn on a board or your own seed has wires. Choosing another rule brings the earlier seed back.
- **All tilings** runs the wall's rule and seed on every tiling at once, as described below. **+** adds one tiling by name. Unsupported or duplicate choices are disabled.
- **More** opens Setup and the Inspector. Setup contains traversal, grid size, neighbors, and the seed pad. It also says whether the wall matches the settings.
- **Neighbors**, in Setup, says which tiles a rule counts on every board: those **Sharing an edge**, or those **Touching at a corner too**. The square and triangle grids count corners either way, as they always have, so the second choice puts the other tilings on the same terms. It changes most of them a lot: a rhombus of Rhombille goes from 4 neighbors to 10. The seed lands on the same cells, and the caption says when corners count.

Every selected board starts from the same seed, rule, traversal, and grid-size policy. The backend rejects incompatible combinations even when a request bypasses the UI.

## All tilings

**All tilings** lays every tiling that runs the current rule over the wall, each playing the same seed on the same clock, sorted by what becomes of the pattern after 60 generations:

- **Keeps changing**: still doing something new at generation 60.
- **Leaves the view**: alive, but no longer in the card. A pattern that later comes back into view does not count, unless it stays away for 8 generations.
- **Settles**: frozen, or repeating with a period of at most 12.
- **Dies out**: no live cell is left.

Each group starts with the tilings that lasted longest. A card marked `*` ended after its pattern had met the edge of the board, so a larger board could end differently. The boards are the wall's own, at its grid size, so a card and its wall board show the same run.

Click a card to look closer: its run plays large, over the others. **‹** and **›** step through the tilings in the order they are laid out, and **‹ All tilings**, or Escape, goes back to your place among them. **Open in the Lab** enlarges the tiling's board on the wall, adding it if need be, paused at the same generation, to zoom, draw, and inspect cells. When the wall is full, as a phone's is with four tilings, it asks which tiling to swap out; **Undo** brings that one back.

The **+** in a card's corner puts that tiling on the wall, and **✓** takes it off. Then choose **Compare these**, or press Escape, to go back. Changing the wall, rule, or seed runs every tiling again. The first time, the page downloads the tilings the wall has not used yet, about 2 MB.

## Gallery and the Lab

**Gallery** shows every selected board at once. Each board is a window onto its tiling, centered where the seed lands. Boards grow taller or wider with the screen, up to about 32 cells on the longer side, so that patches still fill them. The tiling's name and live count are under it. A patch usually continues past the edges; the live count covers only the cells in view, and reads **out of view** when every live cell is outside. The Inspector counts the whole board. The boards evolve in lockstep and share play, pause, step, scrub, and speed controls. A run has no fixed length: it goes on until every board has died out, settled into a repeating pattern, or left its window, rests there for a moment, and starts over on all of them together. Once no board shows a live cell, it starts over without the rest. It also starts over just before a first pattern leaves its window, as long as the other boards would be done within 16 generations, so a wave never leaves an empty board waiting for the rest. The scrubber covers the generations played so far.

A hyperbolic tiling is shown whole, as a disk, because its tiles shrink toward the rim. The tiling goes on forever and the board does not: a large share of its tiles are in the last ring, so what happens at the rim soon reaches the middle. With four or more tiles at a corner, as in {5,4}, {4,5}, and {3,7}, most patterns fade quickly unless **Neighbors** counts corners.

Each board's caption has a small line of its live cells over the generations played so far, with a dot at the generation on screen; like the live count, it covers only the cells in view. **⇥** (End) fast-forwards: it looks ahead to where the run ends, or to generation 2000, and shows that generation paused, so the lines cover the whole run. Playing on from there starts over as usual. Add, replace, or remove tilings without losing the ordering of the survivors.

Click a board's name to enlarge it. This is **the Lab**: that board becomes the hero while the others stay beside or below it; click another name to switch. Under the boards, or beside them on a phone held sideways, are the drawing tools and the actions for the enlarged board: **Back to wall**, **Pattern** (share, copy, paste, import, export), **Replace**, and **Remove**. Back in the gallery, the Inspector has the same actions for the last selected board, with **Enlarge** in place of **Back to wall**. Its **Evidence** line says in one sentence how the selected tiling was built and checked; [TILING_VERIFICATION_STATUS.md](TILING_VERIFICATION_STATUS.md) has the full record. Undo adding, replacing, or removing a board with Ctrl/Cmd+Z. A wall may hold a single board.

Press Escape to peel back from an open sheet, or from one tiling to All tilings and from there to the wall, then from the enlarged board to the gallery.

## Draw on a board

Press a cell on any board, at any generation, to turn it on or off, or drag across several. Drawing changes only that board. It gets an outline and goes **on its own**: it runs on from what you drew, still on the shared clock, so you can compare it with the same tiling's neighbors on the wall.

- **Rejoin** drops the drawing and returns the board to the shared run.
- **Apply to all** takes the board's current cells, in every state, as the new shared seed and restarts every board from them. A board with fewer cells than the pattern needs shows only the part that fits, and the status line names it.

The enlarged board has the full set of tools:

| Tool | Key | What it does |
| --- | --- | --- |
| Pen | B | Draw cells, with brush size 1–3 (keys 1–3) |
| Line, Box | L, R | Drag a straight line or a rectangle, drawn when you let go |
| Fill | F | Fill the connected area of the state you press |
| Eraser | E | Clear cells |
| Kaleidoscope | K | With any of the tools above, draw on every copy of a cell at once |
| Endless | N | Go on past the edge of the board |
| Move | M | Drag the view as far as the tiles go; the middle mouse button does this with any tool |
| Inspect | I | Name a cell, its state, and how many neighbors are live; right-click does this with any tool |

The wheel, a trackpad pinch, or −/+ zoom the view, **All** (0) zooms out as far as it goes, **Center** (C) goes back to the starting view, and **Find** (G) goes to the live cells. The view stops where the next bit would show the edge of the board, so tiles always fill it; a few tiles along a ragged edge stay out of reach. **Move** is off while there is nowhere to go, and zooming in brings it back. Hyperbolic boards, whose round rim is part of the picture, and boards too small to fill the view are shown whole. **Undo**, **Redo**, **Clear**, and **Random** act on the board, and **Patterns** lists the rule's ready-made patterns that fit this tiling.

**Kaleidoscope** is for tilings that repeat. Copies are about eight cells apart, or one repeating unit where that is larger, and drawing on one draws on them all. The first stroke clears the board, unless it already repeats this way. **Random** and **Patterns** are copied too, so one press of **Random** makes a whole wallpaper. Such a board is a view of one endless pattern: tiles at the rim get their missing neighbors from their copies, so the pattern stays symmetrical for as long as it runs. Drawing on it without the kaleidoscope makes it an ordinary board again, with a rim. Undo, a refresh, a new rule, board links, and pattern files all keep the kaleidoscope; **Apply to all** passes on only the cells. It is off on tilings that never repeat, on hyperbolic ones, and under Whirlpool, which turns about the middle of the board.

**Endless** takes the edge away, on the same boards that can have a kaleidoscope and on twenty-three that never repeat (Penrose P3, Heptagonal 7-fold, Enneagonal 9-fold, Hendecagonal 11-fold, Socolar 12-fold, Tridecagonal 13-fold, Socolar (hexagon-square-rhomb), Ammann-Beenker, Goodman-Strauss 7-Fold, Harriss 9-Fold, Binary Rhombs, Ammann A2, Ammann A4, Equithirds, Conch, Tuebingen Triangle, Taylor-Socolar, Schlottmann Square-Triangle, Penrose P2 Kite-Dart, Robinson Triangles, Penrose P1, Danzer 7-Fold, and Ammann A3): there each tile is worked out as the view or the pattern reaches it, and nothing can be copied. The drawing stays as it is, with empty tiles in every direction, and from that generation on it runs as if there were no rim: gliders fly on, and waves keep spreading. This is one change, which Undo takes back. Drag the view as far as you like in any direction: each part of the tiling is laid out as it comes into view. All the tools work anywhere. **Fill** stops at the edge of the view where nothing else stops it, and **Random** fills the middle of the view. **All** zooms out as far as this view goes, about 10,000 tiles, or fewer on a small screen. The caption counts every live cell and says when they are all out of view; **Find** then goes to them, or to where most of them are.

In this view **Kaleidoscope** also changes what is there. Turning it on repeats the part in the middle of the view forever, and turning it off leaves the one copy in the middle. Each is one change for Undo. While the pattern repeats, the caption counts the live cells in one copy.

A drawing without an edge can have at most 10,000 live cells. When the next generation would have more, the run stops there and the caption says so.

The other boards are hidden and do not run until you close the view, by pressing **Endless** again or leaving the board; then they catch up to the same generation. The board then shows only its own part of the drawing, which still runs without a rim, also when you draw on it. **Clear**, **Random**, or a ready-made pattern makes it an ordinary board again. The view also closes when you undo the change that took the edge away. A refresh, a new rule, board links, and pattern files keep the cells that lie off the board. **Apply to all** passes on only the cells on the board.

A drawing is an edit to that board's history. Scrubbing back past the generation you drew on shows the earlier cells, and scrubbing forward shows the drawing again. While any board is on its own, the wall runs on instead of starting over, up to generation 2000.

Ctrl/Cmd+Z undoes the latest drawing first, then changes to the wall, including **Apply to all**, and then the drawing that came before them. Ctrl/Cmd+Shift+Z does them all again in order. Drawings stay when you add, replace, or remove other boards, change layout, change the rule, or enlarge another board. Changing the seed or another setting starts a new run without them. They are not saved in run links; share the board itself for that.

## Open a pattern

A board link (`#share=v1.…`), a pattern file, or a pasted pattern opens on an enlarged board, at generation 0. If the wall already has that tiling at that size and rule, the pattern is drawn on it and the other boards stay. Otherwise the board appears alone, at the pattern's own width and height, and Ctrl/Cmd+Z brings back the wall it replaced. A board too large for the wall (more than 10000 cells) is cropped around the pattern, and the status line says so. A pattern whose rule or tiling the wall cannot run is refused with the reason, and the wall stays as it was.

## Save and share

**Share** copies a run link: a `#/compare&run=v1.<base64url-json>` URL. Opening it restores the setup and rebuilds the wall, paused. Run links, board links, pattern files, and saved runs record when corner neighbors count; one without that record counts edges. If the link names a rule or tiling this version does not have, the status line says so. A link that cannot be read leaves the usual wall and says why.

Refreshing the page brings the wall back paused on the same generation, with its drawings, though they can no longer be undone. This uses `sessionStorage`: each tab keeps its own wall until it is closed, and a new visit opens on the featured one. A link in the address opens only if it is not the one this wall came from.

Saved runs and saved tiling sets use browser `localStorage`, so they remain local to the current browser and device. Run links are the portable format.

## Routes and limits

- A bare URL opens the comparison wall.
- `#/lab&focus=<geometry>` opens the wall with that board enlarged. `#/lab` alone enlarges the selected or first board, and so does a `focus=` that names no board on the wall.
- `#share=v1.…` opens a shared board, enlarged, as described above. A link that cannot be read leaves the usual wall and says why.
- The legacy `#/compare` route still opens the wall.
- `#/editor`, the address of the earlier single-board editor, opens the Lab.

A wall holds at least one tiling and up to 25000 cells on all its boards together, because each generation costs time per cell however many boards hold them. The six densest tilings fit at the largest grid size, and many more fit on a smaller grid. The add button's list says how many cells a tiling needs when it does not fit. Narrow screens also stop at four tilings. Making the window narrower never removes a board, and a grid size that would take the wall past the limit waits until you choose a smaller one or remove a tiling. A run stops at generation 2000, and the work per board is capped to keep interaction responsive: at most 10000 cells, and sides of 3 to 250 units for a board of its own size. The wall runs one shared rule, and one shared seed until you draw on a board.
