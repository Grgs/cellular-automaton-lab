import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bindWallPaging } from "./wall-paging.js";

describe("wall paging", () => {
    let turns: number[];
    let enabled: boolean;
    let stop: () => void;
    let now: number;

    const at = (selector: string) => document.querySelector<HTMLElement>(selector)!;

    function wheel(
        selector: string,
        deltaY: number,
        { after = 16, ...init }: WheelEventInit & { after?: number } = {},
    ): void {
        now += after;
        const event = new WheelEvent("wheel", { deltaY, bubbles: true, ...init });
        Object.defineProperty(event, "timeStamp", { value: now });
        at(selector).dispatchEvent(event);
    }

    /** A finger down, through each point, and up at the last; offsets from its start. */
    function swipe(selector: string, ...path: [number, number][]): void {
        const send = (type: string, [dx, dy]: [number, number]) => {
            const touch = { clientX: 200 + dx, clientY: 300 + dy };
            at(selector).dispatchEvent(
                Object.assign(new Event(type, { bubbles: true }), {
                    touches: type === "touchend" ? [] : [touch],
                    changedTouches: [touch],
                }),
            );
        };
        send("touchstart", [0, 0]);
        path.forEach((point) => send("touchmove", point));
        send("touchend", path.at(-1) ?? [0, 0]);
    }

    beforeEach(() => {
        document.body.innerHTML =
            '<div class="area"><div class="caption"></div><div class="boards"><i class="cell"></i></div><div class="menu"></div></div>';
        turns = [];
        enabled = true;
        now = 1000;
        stop = bindWallPaging({
            area: at(".area"),
            swipeArea: at(".caption"),
            boardsSelector: ".boards",
            ignoreSelector: ".menu",
            isEnabled: () => enabled,
            onTurn: (by) => turns.push(by),
        });
    });
    afterEach(() => {
        stop();
        vi.restoreAllMocks();
    });

    it("turns one page per gesture, however long it glides", () => {
        for (let event = 0; event < 60; event += 1) {
            wheel(".cell", 30);
        }
        expect(turns).toEqual([1]);
        wheel(".cell", -100, { after: 400 });
        expect(turns).toEqual([1, -1]);
    });

    it("ignores small, sideways, and zooming movement", () => {
        wheel(".cell", 20);
        wheel(".cell", 60, { after: 400, deltaX: 90 });
        wheel(".cell", 100, { after: 400, ctrlKey: true });
        expect(turns).toEqual([]);
    });

    it("lets the boards scroll to their end first", () => {
        const boards = at(".boards");
        Object.defineProperties(boards, {
            scrollHeight: { value: 900 },
            clientHeight: { value: 500 },
        });
        wheel(".cell", 100, { after: 400 });
        // The gesture that reaches the end does not turn the page as well.
        boards.scrollTop = 400;
        wheel(".cell", 100);
        expect(turns).toEqual([]);
        wheel(".cell", 100, { after: 400 });
        expect(turns).toEqual([1]);
    });

    it("leaves menus alone, and rests when it is off", () => {
        wheel(".menu", 100);
        enabled = false;
        wheel(".cell", 100, { after: 400 });
        swipe(".caption", [-120, 0]);
        swipe(".cell", [0, -120]);
        enabled = true;
        swipe(".menu", [0, -120]);
        expect(turns).toEqual([]);
    });

    it("turns with a sideways swipe on the caption", () => {
        swipe(".caption", [-120, 10]);
        swipe(".caption", [120, -10]);
        swipe(".caption", [-60, 80]);
        expect(turns).toEqual([1, -1]);
    });

    it("turns with a swipe up or down on the boards, where sideways draws", () => {
        swipe(".cell", [5, -120]);
        swipe(".cell", [-5, 120]);
        expect(turns).toEqual([1, -1]);
        swipe(".cell");
        swipe(".cell", [0, -30]);
        swipe(".cell", [-120, 0]);
        // Set off sideways, so it is drawing, wherever it ends.
        swipe(".cell", [20, 0], [20, -120]);
        expect(turns).toEqual([1, -1]);
    });

    it("does not turn the page with the swipe that scrolls the boards", () => {
        const boards = at(".boards");
        Object.defineProperties(boards, {
            scrollHeight: { value: 900 },
            clientHeight: { value: 500 },
        });
        boards.addEventListener("touchmove", () => (boards.scrollTop = 400), { once: true });
        swipe(".cell", [0, -120]);
        expect(turns).toEqual([]);
        swipe(".cell", [0, -120]);
        expect(turns).toEqual([1]);
        swipe(".cell", [0, 120]);
        expect(turns).toEqual([1]);
    });
});
