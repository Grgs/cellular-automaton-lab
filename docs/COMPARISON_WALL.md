# Comparison Wall

The comparison wall is the app's landing view. It projects one shared seed and rule onto several tilings, then plays every result on one clock so differences in local neighborhood are easy to see.

Open the [standalone demo](https://grgs.github.io/cellular-automaton-lab/) or visit the bare URL of a local server. On a first visit, the wall autoplays a curated four-tiling demo, or rests on a lively frame when reduced motion is enabled. Later visits load the same demo paused.

## Configure a run

The bar under the boards holds the whole run: playback, speed, rule, seed, tilings, and **Share**. Changing one rebuilds the wall by itself.

- **Seed** chooses a named shape, or **Draw your own…**, which opens Setup at the bit-level seed pad. A custom seed is a string: one digit per cell, outward from the center, with 0 for dead, 1 for live, and higher digits for a rule's other states.
- **Rule** lists topology-universal rules suitable for a multi-family comparison. The Whirlpool rule is available only in the Lab, because the browser engine that runs drawings does not have it yet.
- **Tilings** opens the searchable visual picker, and **Add tiling** adds one board in place. Unsupported or duplicate choices are disabled.
- **More** opens Setup, Analysis, and the Inspector. Setup contains traversal, analysis steps, grid size, and the seed pad. It also says whether the wall matches the settings.

Every selected board starts from the same seed, rule, traversal, and grid-size policy. The backend rejects incompatible combinations even when a request bypasses the UI.

## Gallery and speaker view

**Gallery** shows every selected board at once. Each board is a window onto its tiling, centered where the seed lands, so a patch usually continues past the edges and the live count includes cells you cannot see. The boards evolve in lockstep and share play, pause, step, scrub, and speed controls. A run has no fixed length: it goes on until every board has died out, settled into a repeating pattern, or left its window, rests there for a moment, and starts over on all of them together. Once no board shows a live cell, it starts over without the rest. The scrubber covers the generations played so far. Add, replace, or remove tilings without losing the ordering of the survivors.

Click a board's name to enter **speaker view**. That board becomes the hero while the others stay beside or below it; click another name to switch. Under the boards are the drawing tools and the actions for the enlarged board: return to the wall, open that exact generation in the Lab, **Replace**, and **Remove**. Back in the gallery, the Inspector has the same actions for the last selected board. Undo adding, replacing, or removing a board with Ctrl/Cmd+Z.

Press Escape to peel back from an open sheet or analysis overlay, then from speaker view to the gallery.

## Draw on a board

Press a cell on any board, at any generation, to turn it on or off, or drag across several. Drawing changes only that board. It gets an outline and goes **on its own**: it runs on from what you drew, still on the shared clock, so you can compare it with the same tiling's neighbors on the wall.

- **Rejoin** drops the drawing and returns the board to the shared run.
- **Apply to all** takes the board's current cells, in every state, as the new shared seed and restarts every board from them. A board with fewer cells than the pattern needs shows only the part that fits, and the status line names it.

Speaker view also has tools: pen, eraser, brush sizes 1–3, the rule's states, undo, redo, and clear.

A drawing is an edit to that board's history. Scrubbing back past the generation you drew on shows the earlier cells, and scrubbing forward shows the drawing again. While any board is on its own, the wall runs on instead of starting over, up to generation 2000.

Ctrl/Cmd+Z undoes drawing first, then changes to the wall, including **Apply to all**. Drawings stay when you add, replace, or remove other boards, change layout, or visit the Lab. Changing the seed, rule, or another setting starts a new run without them. They are not saved in run links.

## Analyze a comparison

Open **Analysis** from **More** to run the same seed to a fixed horizon. The result includes:

- a normalized population portrait, `live(t) / live(0)`, grouped by tiling family
- cell count and initial/final population for every tiling
- end-state classification
- actions to open or copy the beginning and ending board states as normal share links

Analysis is calculated on demand and does not disturb the synchronized wall playback.

## Save and share

**Share** copies a run link: a `#/compare&run=v1.<base64url-json>` URL. Opening it restores the setup and rebuilds the wall, paused.

Saved runs and saved tiling sets use browser `localStorage`, so they work in both the Flask app and standalone demo but remain local to the current browser and device. Run links are the portable format.

## Routes and limits

- A bare URL opens the comparison wall.
- `#/lab` opens the single-board editor.
- A bare `#share=` board link also opens the Lab.
- The legacy `#/compare` route still opens the wall.
- `&focus=<geometry>` deep-links to a selected board in speaker view.

A wall holds two to six tilings, or at most four on narrow screens and low-core devices. A run stops at generation 2000, and the work per board is capped to keep interaction responsive. The wall compares one shared rule, and one shared seed until you draw on a board. Use the Lab for a board with its own rule or size.
