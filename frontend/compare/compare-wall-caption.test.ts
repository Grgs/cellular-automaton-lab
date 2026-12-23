import { describe, expect, it, vi } from "vitest";

import { FEATURED_WALLS } from "./compare-featured-walls.js";
import type { CompareRunConfig } from "./compare-run-link.js";
import { createWallCaption } from "./compare-wall-caption.js";

const FIRST = FEATURED_WALLS[0]!.config;
const OWN: CompareRunConfig = { ...FIRST, geometries: ["square", "hex"] };

function mountCaption(start: CompareRunConfig) {
    let config = start;
    const onChooseWall = vi.fn((chosen: CompareRunConfig, _by: number) => {
        config = chosen;
        caption.show(chosen);
    });
    const caption = createWallCaption({
        ruleSelect: document.createElement("select"),
        seedSelect: document.createElement("select"),
        actions: [],
        getConfig: () => config,
        onChooseWall,
        describeOwnWall: () => "A wall of your own.",
    });
    caption.show(start);
    const position = () => caption.element.querySelector(".compare-caption-position")?.textContent;
    const select = caption.element.querySelector("select")!;
    return { caption, onChooseWall, position, select };
}

describe("wall caption", () => {
    const count = FEATURED_WALLS.length;

    it("steps through the featured walls and round to the first", () => {
        const { caption, onChooseWall, position } = mountCaption(FIRST);
        expect(position()).toBe(`1 / ${count}`);
        caption.turn(-1);
        expect(onChooseWall).toHaveBeenLastCalledWith(FEATURED_WALLS[count - 1]!.config, -1);
        caption.turn(1);
        expect(onChooseWall).toHaveBeenLastCalledWith(FIRST, 1);
    });

    it("keeps a wall of your own as the last page", () => {
        const { caption, onChooseWall, position, select } = mountCaption(OWN);
        expect(position()).toBe(`${count + 1} / ${count + 1}`);
        caption.turn(1);
        expect(onChooseWall).toHaveBeenLastCalledWith(FIRST, 1);
        expect(position()).toBe(`1 / ${count + 1}`);
        expect(select.options[0]?.hidden).toBe(false);
        caption.turn(-1);
        expect(onChooseWall).toHaveBeenLastCalledWith(OWN, -1);
    });

    it("goes to a chosen wall, moving the way it lies", () => {
        const { onChooseWall, select } = mountCaption(FIRST);
        select.value = "2";
        select.dispatchEvent(new Event("change"));
        expect(onChooseWall).toHaveBeenLastCalledWith(FEATURED_WALLS[2]!.config, 1);
        select.value = "1";
        select.dispatchEvent(new Event("change"));
        expect(onChooseWall).toHaveBeenLastCalledWith(FEATURED_WALLS[1]!.config, -1);
    });
});
