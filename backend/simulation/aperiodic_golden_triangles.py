"""What the tilings made of golden triangles share: exact corners and patch records.

A corner is the four whole numbers that count its steps along 1, z, ``z**2``, and
``z**3``, with z a turn by 72 degrees, so everything stays exact until the final
coordinates.
"""

from __future__ import annotations

import math

from backend.simulation.aperiodic_support import (
    PatchRecord,
    Vec,
    polygon_centroid,
    rounded_point,
)

Corner = tuple[int, int, int, int]

ORIGIN: Corner = (0, 0, 0, 0)
UNITS: tuple[Corner, ...] = ((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1))
DIRECTIONS = 10
LEFT = "left"
RIGHT = "right"

_ROOT = math.sqrt(5)
# 1, z, z**2 and z**3, without cosines, whose last digit depends on the platform.
STEPS = (
    complex(1, 0),
    complex((_ROOT - 1) / 4, math.sqrt((5 + _ROOT) / 8)),
    complex(-(_ROOT + 1) / 4, math.sqrt((5 - _ROOT) / 8)),
    complex(-(_ROOT + 1) / 4, -math.sqrt((5 - _ROOT) / 8)),
)


def add(corner: Corner, other: Corner, times: int = 1) -> Corner:
    a, b, c, d = (x + times * y for x, y in zip(corner, other, strict=True))
    return (a, b, c, d)


def turn(corner: Corner) -> Corner:
    """Multiply by z, using ``z**4 = -1 - z - z**2 - z**3``."""
    a, b, c, d = corner
    return (-d, a - d, b - d, c - d)


def grow(corner: Corner) -> Corner:
    """Multiply by ``z**2 + z**3``, which is minus the golden mean."""
    twice = turn(turn(corner))
    return add(twice, turn(twice))


def _whole_sides() -> tuple[Corner, ...]:
    sides = [UNITS[0]]
    while len(sides) < DIRECTIONS:
        # Three turns by 72 degrees and half a turn make 36 degrees.
        sides.append(add(ORIGIN, turn(turn(turn(sides[-1]))), -1))
    return tuple(sides)


# One step in each direction, 36 degrees apart.
SIDES = _whole_sides()


def position(corner: Corner) -> complex:
    return sum((count * step for count, step in zip(corner, STEPS, strict=True)), 0j)


def triangle_chirality(
    vertices: tuple[tuple[float, float], tuple[float, float], tuple[float, float]],
) -> str:
    (ax, ay), (bx, by), (cx, cy) = vertices
    area_twice = ((bx - ax) * (cy - ay)) - ((cx - ax) * (by - ay))
    return "left" if area_twice >= 0 else "right"


def triangle_orientation_token(
    vertices: tuple[tuple[float, float], tuple[float, float], tuple[float, float]],
) -> str:
    edges: list[tuple[float, tuple[float, float], tuple[float, float]]] = []
    for index, start in enumerate(vertices):
        end = vertices[(index + 1) % len(vertices)]
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        edges.append((dx * dx + dy * dy, start, end))
    _, start, end = max(edges, key=lambda item: item[0])
    angle = math.degrees(math.atan2(end[1] - start[1], end[0] - start[0]))
    return str(int(round(angle)) % 360)


def triangle_record(
    *,
    cell_id: str,
    kind: str,
    vertices: tuple[tuple[float, float], tuple[float, float], tuple[float, float]],
    tile_family: str,
    orientation_token: str | None = None,
    chirality_token: str | None = None,
) -> PatchRecord:
    rounded_vertices = [rounded_point(vertex) for vertex in vertices]
    triangle_vertices: tuple[
        tuple[float, float],
        tuple[float, float],
        tuple[float, float],
    ] = (rounded_vertices[0], rounded_vertices[1], rounded_vertices[2])
    centroid = polygon_centroid(tuple(Vec(x, y) for x, y in triangle_vertices))
    return {
        "id": cell_id,
        "kind": kind,
        "center": rounded_point(centroid),
        "vertices": triangle_vertices,
        "tile_family": tile_family,
        "orientation_token": (
            orientation_token
            if orientation_token is not None
            else triangle_orientation_token(triangle_vertices)
        ),
        "chirality_token": (
            chirality_token
            if chirality_token is not None
            else triangle_chirality(triangle_vertices)
        ),
    }
