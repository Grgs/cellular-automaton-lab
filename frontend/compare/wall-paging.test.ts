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

    function swipe(dx: number, dy: number): void {
        const send = (type: string, touches: object[], changedTouches: object[]) =>
            at(".caption").dispatchEvent(
                Object.assign(new Event(type, { bubbles: true }), { touches, changedTouches }),
            );
        const from = { clientX: 200, clientY: 100 };
        send("touchstart", [from], [from]);
        send("touchend", [], [{ clientX: 200 + dx, clientY: 100 + dy }]);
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
        swipe(-120, 0);
        expect(turns).toEqual([]);
    });

    it("turns with a sideways swipe on the caption", () => {
        swipe(-120, 10);
        swipe(120, -10);
        swipe(-60, 80);
        expect(turns).toEqual([1, -1]);
    });
});
