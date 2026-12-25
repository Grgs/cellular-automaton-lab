import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readWallSession, writeWallSession, type WallSession } from "./wall-session.js";
import { memoryStorage } from "../test-helpers/compare-panel.js";

const SESSION: WallSession = {
    link: "v1.abc",
    config: {
        seed: "101",
        rule: "conway",
        traversal: "bfs",
        grid_size: 16,
        geometries: ["square", "hex"],
    },
    generation: 7,
    speed: 2,
    drawings: { hex: [{ generation: 0, cells: { "c:1:1": 1 } }] },
    endless: "hex",
    ownWall: null,
};

describe("wall session", () => {
    let store: Storage;

    beforeEach(() => {
        store = memoryStorage();
        vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => store);
    });
    afterEach(() => vi.restoreAllMocks());

    it("comes back for the same link or none, but not over another one", () => {
        writeWallSession(SESSION);
        expect(readWallSession("v1.abc")).toEqual(SESSION);
        expect(readWallSession(null)).toEqual({ ...SESSION, link: null });
        expect(readWallSession("v1.other")).toBeNull();

        writeWallSession(null);
        expect(readWallSession(null)).toBeNull();
    });

    it("drops drawings and numbers it cannot use", () => {
        const [key] = (writeWallSession(SESSION), [store.key(0)!]);
        store.setItem(
            key,
            JSON.stringify({
                ...SESSION,
                generation: 1e9,
                speed: "fast",
                drawings: {
                    ...SESSION.drawings,
                    square: [{ generation: -1, cells: {} }],
                    kagome: [],
                },
            }),
        );
        expect(readWallSession("v1.abc")).toEqual({ ...SESSION, generation: 0, speed: 1 });
    });

    it("keeps the wall when its drawings do not fit in storage", () => {
        const write = store.setItem.bind(store);
        store.setItem = (key, value) => {
            if (value.includes("c:1:1")) {
                throw new DOMException("full", "QuotaExceededError");
            }
            write(key, value);
        };
        writeWallSession(SESSION);
        expect(readWallSession("v1.abc")).toEqual({ ...SESSION, drawings: {} });
    });

    it("does without storage the browser withholds", () => {
        vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
            throw new DOMException("denied", "SecurityError");
        });
        expect(() => writeWallSession(SESSION)).not.toThrow();
        expect(readWallSession(null)).toBeNull();
    });
});
