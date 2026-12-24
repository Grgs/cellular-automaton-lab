/**
 * Shareable URL state for compare workspace run configurations.
 *
 * The hash format is:
 *
 *     #/compare&run=v1.<base64url(JSON.stringify(CompareRunConfig))>
 *
 * This intentionally mirrors the board `share=` slot model while keeping the
 * compare workspace route as its own hash segment.
 */

import { currentBoardSizes, currentGeometries } from "../merged-tilings.js";
import type { BoardSize } from "../types/domain.js";
import { MAX_COMPARE_GRID_SIZE, MIN_COMPARE_GRID_SIZE } from "./compare-limits.js";

export const COMPARE_ROUTE_SLOT = "/compare";
export const COMPARE_RUN_HASH_KEY = "run";
export const COMPARE_RUN_VERSION_TAG = "v1";

const RUN_HASH_PREFIX = `${COMPARE_RUN_HASH_KEY}=`;
const RUN_BODY_PREFIX = `${COMPARE_RUN_VERSION_TAG}.`;

export interface CompareRunConfig {
    seed: string;
    rule: string;
    traversal: string;
    grid_size: number;
    geometries: readonly string[];
    pattern?: string;
    /** Tilings whose board has its own size, as an opened pattern's does. */
    board_sizes?: Readonly<Record<string, BoardSize>>;
    /** Present when tiles that touch at a corner count as neighbors too. */
    corner_neighbors?: true;
}

interface HashSlot {
    tagWithEquals: string;
    body: string;
    raw: string;
}

export class CompareRunLinkDecodeError extends Error {}

const DAMAGED_LINK = "This run link is damaged or incomplete.";

function base64UrlEncode(value: string): string {
    const utf8Bytes = new TextEncoder().encode(value);
    let binary = "";
    for (const byte of utf8Bytes) {
        binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): string {
    const padded = value
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
    let binary: string;
    try {
        binary = atob(padded);
    } catch {
        throw new CompareRunLinkDecodeError(DAMAGED_LINK);
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

function splitHashIntoSlots(hash: string): HashSlot[] {
    const trimmed = hash.startsWith("#") ? hash.slice(1) : hash;
    if (!trimmed) {
        return [];
    }
    return trimmed
        .split("&")
        .filter((segment) => segment.length > 0)
        .map((segment) => {
            const eqIndex = segment.indexOf("=");
            if (eqIndex === -1) {
                return { tagWithEquals: segment, body: "", raw: segment };
            }
            return {
                tagWithEquals: segment.slice(0, eqIndex + 1),
                body: segment.slice(eqIndex + 1),
                raw: segment,
            };
        });
}

function joinSlots(slots: readonly string[]): string {
    return slots.length > 0 ? `#${slots.join("&")}` : "";
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateNonEmptyString(value: unknown, field: string): string {
    if (typeof value !== "string" || value.trim().length === 0) {
        throw new CompareRunLinkDecodeError(`Run link is invalid: ${field} is required.`);
    }
    return value;
}

function validateInteger(value: unknown, field: string, low: number, high: number): number {
    if (typeof value !== "number" || !Number.isInteger(value) || value < low || value > high) {
        throw new CompareRunLinkDecodeError(
            `Run link is invalid: ${field} must be an integer from ${low} to ${high}.`,
        );
    }
    return value;
}

function validateGeometries(value: unknown): readonly string[] {
    if (!Array.isArray(value) || value.length === 0) {
        throw new CompareRunLinkDecodeError(
            "Run link is invalid: at least one tiling is required.",
        );
    }
    for (const item of value) {
        if (typeof item !== "string" || item.trim().length === 0) {
            throw new CompareRunLinkDecodeError(
                "Run link is invalid: tilings must be non-empty strings.",
            );
        }
    }
    return currentGeometries(value);
}

const OWN_SIDES = [3, 250] as const;
/** The deepest patch any tiling is exported at. */
const LARGEST_PATCH_DEPTH = 24;

function validateBoardSizes(value: unknown): Record<string, BoardSize> {
    if (!isRecord(value)) {
        throw new CompareRunLinkDecodeError("Run link is invalid: board_sizes must be an object.");
    }
    return Object.fromEntries(
        Object.entries(value).map(([geometry, size]) => {
            const { width, height, patch_depth } = isRecord(size) ? size : {};
            return [
                geometry,
                {
                    width: validateInteger(width, "board width", ...OWN_SIDES),
                    height: validateInteger(height, "board height", ...OWN_SIDES),
                    ...(patch_depth === undefined
                        ? {}
                        : {
                              patch_depth: validateInteger(
                                  patch_depth,
                                  "patch depth",
                                  0,
                                  LARGEST_PATCH_DEPTH,
                              ),
                          }),
                },
            ];
        }),
    );
}

/** A run read from outside the app; throws when it is not one. */
export function validateRunConfig(value: unknown): CompareRunConfig {
    if (!isRecord(value)) {
        throw new CompareRunLinkDecodeError(DAMAGED_LINK);
    }
    const config: CompareRunConfig = {
        seed: typeof value.seed === "string" ? value.seed : "",
        rule: validateNonEmptyString(value.rule, "rule"),
        traversal: validateNonEmptyString(value.traversal, "traversal"),
        grid_size: validateInteger(
            value.grid_size,
            "grid_size",
            MIN_COMPARE_GRID_SIZE,
            MAX_COMPARE_GRID_SIZE,
        ),
        geometries: validateGeometries(value.geometries),
    };
    if (value.pattern !== undefined) {
        config.pattern = validateNonEmptyString(value.pattern, "pattern");
    }
    if (value.board_sizes !== undefined) {
        config.board_sizes = currentBoardSizes(validateBoardSizes(value.board_sizes));
    }
    if (value.corner_neighbors === true) {
        config.corner_neighbors = true;
    }
    return config;
}

export function encodeCompareRunFragment(config: CompareRunConfig): string {
    return `${RUN_HASH_PREFIX}${RUN_BODY_PREFIX}${base64UrlEncode(JSON.stringify(config))}`;
}

/** The raw run-slot body including its version tag (e.g. `v1.<payload>`), or null if absent. */
export function readCompareRunBodyFromHash(hash: string): string | null {
    for (const slot of splitHashIntoSlots(hash)) {
        if (slot.tagWithEquals === RUN_HASH_PREFIX) {
            return slot.body;
        }
    }
    return null;
}

/** The hash without its run slot. */
export function clearCompareRunFragment(hash: string): string {
    return joinSlots(
        splitHashIntoSlots(hash)
            .filter((slot) => slot.tagWithEquals !== RUN_HASH_PREFIX)
            .map((slot) => slot.raw),
    );
}

export function decodeCompareRunFragment(hash: string): CompareRunConfig | null {
    const body = readCompareRunBodyFromHash(hash);
    if (!body) {
        return null;
    }
    if (!body.startsWith(RUN_BODY_PREFIX)) {
        // A run slot is present but tagged with a version this build does not
        // understand; surface that instead of silently dropping the link.
        throw new CompareRunLinkDecodeError(
            "This run link was created by a newer version of the app and can't be opened here.",
        );
    }
    const payload = body.slice(RUN_BODY_PREFIX.length);
    let parsed: unknown;
    try {
        parsed = JSON.parse(base64UrlDecode(payload));
    } catch (error) {
        if (error instanceof CompareRunLinkDecodeError) {
            throw error;
        }
        throw new CompareRunLinkDecodeError(DAMAGED_LINK);
    }
    return validateRunConfig(parsed);
}

export function buildCompareRunUrl(config: CompareRunConfig, currentUrl: string): string {
    const hashIndex = currentUrl.indexOf("#");
    const baseUrl = hashIndex === -1 ? currentUrl : currentUrl.slice(0, hashIndex);
    const existingHash = hashIndex === -1 ? "" : currentUrl.slice(hashIndex + 1);
    // A shared board is not part of the run, and would be opened over it.
    const dropped = [COMPARE_ROUTE_SLOT, RUN_HASH_PREFIX, "share="];
    const slots = splitHashIntoSlots(existingHash)
        .filter((slot) => !dropped.includes(slot.tagWithEquals))
        .map((slot) => slot.raw);
    const merged = [COMPARE_ROUTE_SLOT, encodeCompareRunFragment(config), ...slots];
    return `${baseUrl}${joinSlots(merged)}`;
}
