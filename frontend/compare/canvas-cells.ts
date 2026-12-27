/** What drawing cells on a canvas takes: their outlines, and CSS colors it can read. */

import type { PointPayload } from "../types/domain.js";
import { polygonArea } from "./compare-thumbnail.js";

/** The widest a cell's outline gets, as a share of the cell's own width. */
const WIDEST_LINE = 0.1;

/** The usual outline's width in CSS pixels, and its colors on empty and on live cells. */
export const LINE_PX = 0.8;
export const EMPTY_LINE = "rgba(31, 36, 48, 0.14)";
export const LIVE_LINE = "rgba(248, 241, 229, 0.4)";

export type ColorResolver = (color: string) => string;

/**
 * Add a cell to a path of many. It ends with a line back to its first corner, since
 * Chrome measures the whole path for each `closePath`: seconds, with thousands of cells.
 */
export function addCell(path: Path2D, vertices: readonly PointPayload[]): void {
    vertices.forEach(({ x, y }, index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    const [first] = vertices;
    if (first) {
        path.lineTo(first.x, first.y);
    }
}

export function cellPath(vertices: readonly PointPayload[]): Path2D {
    const path = new Path2D();
    addCell(path, vertices);
    // Joins the ends, which shows where the line is wide.
    path.closePath();
    return path;
}

/** How wide to draw a cell's outline: `usual`, but thinner on cells it would fill. */
export function outlineWidth(vertices: readonly PointPayload[], usual: number): number {
    return Math.min(usual, Math.sqrt(polygonArea(vertices)) * WIDEST_LINE);
}

/**
 * CSS colors, custom properties included, as the canvas takes them. Each is looked
 * up once, so a change of theme needs a new resolver.
 */
export function createColorResolver(host: Element): ColorResolver {
    const known = new Map<string, string>();
    return (color) => {
        let resolved = known.get(color);
        if (resolved === undefined) {
            const probe = document.createElement("span");
            probe.hidden = true;
            probe.style.color = color;
            host.append(probe);
            resolved = getComputedStyle(probe).color || color;
            probe.remove();
            known.set(color, resolved);
        }
        return resolved;
    };
}
