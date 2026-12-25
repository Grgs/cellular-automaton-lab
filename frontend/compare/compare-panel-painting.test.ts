import { describe, expect, it, vi } from "vitest";

import {
    mountWithLoadedFilmstrip,
    paintCell,
    twoBoardFilmstrip,
    useComparePanelEnvironment,
} from "../test-helpers/compare-panel.js";

describe("comparison wall painting", () => {
    useComparePanelEnvironment();

    const firstBoard = (): HTMLElement =>
        document.querySelector<HTMLElement>(".compare-filmstrip-board")!;
    const isPainted = (): boolean => firstBoard().classList.contains("is-painted");
    const status = (): string =>
        document.querySelector<HTMLElement>(".compare-status")?.textContent ?? "";
    const press = (key: string, shiftKey = false): boolean =>
        document.dispatchEvent(
            new KeyboardEvent("keydown", {
                key,
                ctrlKey: true,
                shiftKey,
                bubbles: true,
                cancelable: true,
            }),
        );
    const applyToAll = (): void =>
        firstBoard().querySelector<HTMLButtonElement>('[aria-label^="Apply to all"]')!.click();

    it("paints without rerunning, and undoes from the keyboard", async () => {
        const { handle, filmstripRequest, seedField } = await mountWithLoadedFilmstrip();

        paintCell("c:1:1");
        expect(isPainted()).toBe(true);
        expect(status()).toContain("on its own");
        press("z");
        expect(isPainted()).toBe(false);
        expect(status()).toContain("back on the shared run");
        press("z", true);
        expect(isPainted()).toBe(true);

        expect(filmstripRequest).toHaveBeenCalledOnce();
        expect(seedField.value).toBe("101");
        handle.dispose();
    });

    it("names the boards an applied pattern does not fit on", async () => {
        const filmstrip = twoBoardFilmstrip();
        const [square, hex] = filmstrip.tilings;
        // The painted cell comes second in the seed, and the other board has one cell.
        square!.seed_order = ["c:2:1", "c:1:1"];
        const { handle, filmstripRequest, sourceFilmstrip } = await mountWithLoadedFilmstrip({
            filmstrip,
        });
        filmstripRequest.mockResolvedValue({
            ...sourceFilmstrip,
            tilings: [square!, { ...hex!, cell_count: 1 }],
        });
        paintCell("c:1:1");
        paintCell("c:1:1");

        applyToAll();
        await vi.waitFor(() => expect(status()).toMatch(/^Too small to show this pattern: Hex/));
        expect(status()).not.toContain("Square");
        handle.dispose();
    });

    it("restarts every board from a painting, and undoes that", async () => {
        const { handle, filmstripRequest, seedField } = await mountWithLoadedFilmstrip();
        paintCell("c:1:1");
        expect(seedField.value).toBe("101");

        applyToAll();
        // The painting switched off the only live cell the test board knows.
        expect(seedField.value).toBe("0");
        await vi.waitFor(() => expect(filmstripRequest).toHaveBeenCalledTimes(2));
        expect(filmstripRequest.mock.calls[1]?.[0]).toMatchObject({ seed: "0" });
        await vi.waitFor(() => expect(isPainted()).toBe(false));
        await vi.waitFor(() =>
            expect(document.querySelector<HTMLElement>(".compare-history-snackbar")?.hidden).toBe(
                false,
            ),
        );

        press("z");
        await vi.waitFor(() => expect(seedField.value).toBe("101"));
        await vi.waitFor(() => expect(isPainted()).toBe(true));

        // The drawing itself can still be undone, and all of it redone.
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));
        press("z");
        expect(isPainted()).toBe(false);
        press("z", true);
        expect(isPainted()).toBe(true);
        expect(seedField.value).toBe("101");
        press("z", true);
        await vi.waitFor(() => expect(seedField.value).toBe("0"));
        await vi.waitFor(() => expect(isPainted()).toBe(false));
        expect(filmstripRequest).toHaveBeenCalledTimes(2);

        // A drawing on the new wall can be redone too, once that wall is back.
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));
        paintCell("c:1:1");
        press("z");
        expect(isPainted()).toBe(false);
        press("z");
        await vi.waitFor(() => expect(seedField.value).toBe("101"));
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));
        expect(isPainted()).toBe(true);
        press("z", true);
        await vi.waitFor(() => expect(seedField.value).toBe("0"));
        await vi.waitFor(() => expect(status()).toContain("Filmstrip ready"));
        expect(isPainted()).toBe(false);
        press("z", true);
        expect(isPainted()).toBe(true);
        expect(seedField.value).toBe("0");
        handle.dispose();
    });
});
