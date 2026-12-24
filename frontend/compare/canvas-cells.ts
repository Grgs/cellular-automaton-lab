/** What drawing cells on a canvas takes: their outlines, and CSS colors it can read. */

import type { PointPayload } from "../types/domain.js";

export type ColorResolver = (color: string) => string;

export function cellPath(vertices: readonly PointPayload[]): Path2D {
    const path = new Path2D();
    vertices.forEach(({ x, y }, index) => (index === 0 ? path.moveTo(x, y) : path.lineTo(x, y)));
    path.closePath();
    return path;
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
