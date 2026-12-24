import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
    applyThemePreference,
    DEFAULT_THEME,
    preferredTheme,
    readThemePreference,
    THEME_STORAGE_KEY,
} from "./theme.js";

function memoryStorage(initial: Record<string, string> = {}): Storage {
    const values = new Map(Object.entries(initial));
    return {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => void values.set(key, value),
        removeItem: (key) => void values.delete(key),
        clear: () => values.clear(),
        key: (index) => Array.from(values.keys())[index] ?? null,
        get length() {
            return values.size;
        },
    } as Storage;
}

describe("theme colors", () => {
    const styles = readFileSync("frontend/styles.css", "utf8");
    const luminance = (hex: string): number => {
        const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((start) => {
            const value = parseInt(hex.slice(start, start + 2), 16) / 255;
            return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };

    it.each([
        ["light", /^:root \{(.*?)^\}/ms],
        ["dark", /^:root\[data-theme="dark"\] \{(.*?)^\}/ms],
    ])("keeps muted text readable on the %s page", (_theme, block) => {
        const rules = styles.match(block)?.[1] ?? "";
        const muted = rules.match(/--muted: (#[0-9a-f]{6})/)![1]!;
        const page = rules.match(/--page-bg:[^;]*/)![0].match(/#[0-9a-f]{6}/g)!;
        for (const background of [rules.match(/--bg: (#[0-9a-f]{6})/)![1]!, ...page]) {
            const [dark = 0, light = 0] = [luminance(muted), luminance(background)].sort(
                (left, right) => left - right,
            );
            expect((light + 0.05) / (dark + 0.05), background).toBeGreaterThanOrEqual(4.5);
        }
    });
});

describe("theme preference", () => {
    it("uses the current light OS preference when dark does not match", () => {
        const media = (query: string) => ({ matches: query.includes("light") });

        expect(preferredTheme(media)).toBe("light");
    });

    it("uses the configured default when no OS preference is available", () => {
        const media = () => ({ matches: false });

        expect(preferredTheme(media)).toBe(DEFAULT_THEME);
    });

    it("reads existing stored light and dark values as explicit preferences", () => {
        expect(
            readThemePreference({
                storage: memoryStorage({ [THEME_STORAGE_KEY]: "light" }),
            }),
        ).toBe("light");
        expect(
            readThemePreference({
                storage: memoryStorage({ [THEME_STORAGE_KEY]: "dark" }),
            }),
        ).toBe("dark");
    });

    it("represents system preference by removing explicit storage", () => {
        const root = document.createElement("html");
        const storage = memoryStorage({ [THEME_STORAGE_KEY]: "dark" });
        const media = (query: string) => ({ matches: query.includes("light") });

        expect(applyThemePreference("system", { root, storage, media })).toBe("light");
        expect(root.dataset.theme).toBe("light");
        expect(storage.getItem(THEME_STORAGE_KEY)).toBeNull();
        expect(readThemePreference({ storage })).toBe("system");
    });

    it("stores explicit preferences and applies them immediately", () => {
        const root = document.createElement("html");
        const storage = memoryStorage();

        expect(applyThemePreference("dark", { root, storage })).toBe("dark");
        expect(root.dataset.theme).toBe("dark");
        expect(storage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    });
});
