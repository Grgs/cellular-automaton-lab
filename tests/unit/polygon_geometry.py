"""Plain polygon measurements for tiling tests.

These are written from first principles and never call the tiling generators, so
a test can use them as an independent check on generated geometry.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

Point = tuple[float, float]


def polygon_area(polygon: Sequence[Point]) -> float:
    following = [*polygon[1:], polygon[0]]
    doubled = sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(polygon, following, strict=True))
    return abs(doubled) / 2.0


def edge_lengths(polygon: Sequence[Point]) -> list[float]:
    following = [*polygon[1:], polygon[0]]
    return [math.dist(start, end) for start, end in zip(polygon, following, strict=True)]


def squared_edge_lengths(polygon: Sequence[Point]) -> list[float]:
    """Sorted squared lengths, which stay exact for integer-lattice polygons."""
    following = [*polygon[1:], polygon[0]]
    return sorted(
        (x2 - x1) ** 2 + (y2 - y1) ** 2
        for (x1, y1), (x2, y2) in zip(polygon, following, strict=True)
    )


def min_interior_angle(polygon: Sequence[Point]) -> float:
    """Smallest interior angle of a convex polygon, in degrees."""
    count = len(polygon)
    smallest = 360.0
    for index, current in enumerate(polygon):
        previous = polygon[index - 1]
        following = polygon[(index + 1) % count]
        ax, ay = previous[0] - current[0], previous[1] - current[1]
        bx, by = following[0] - current[0], following[1] - current[1]
        cosine = (ax * bx + ay * by) / (math.hypot(ax, ay) * math.hypot(bx, by))
        smallest = min(smallest, math.degrees(math.acos(max(-1.0, min(1.0, cosine)))))
    return smallest


def _point_in_polygon(point: Point, polygon: Sequence[Point]) -> bool:
    x, y = point
    inside = False
    for index, (xi, yi) in enumerate(polygon):
        xj, yj = polygon[index - 1]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            inside = not inside
    return inside


def covered_unit_cells(polygon: Sequence[Point]) -> set[tuple[int, int]]:
    """Unit lattice cells whose centers lie inside the polygon."""
    all_x = [int(x) for x, _ in polygon]
    all_y = [int(y) for _, y in polygon]
    return {
        (x, y)
        for x in range(min(all_x), max(all_x))
        for y in range(min(all_y), max(all_y))
        if _point_in_polygon((x + 0.5, y + 0.5), polygon)
    }
