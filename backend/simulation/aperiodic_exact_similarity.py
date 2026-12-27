"""Shared exact-arithmetic substitution helper for pinwheel-family generators.

Both ``aperiodic_pinwheel.py`` (Conway-Radin pinwheel, 1:2:sqrt(5)) and
``aperiodic_pinwheel_2_1.py`` (Bielefeld pinwheel-2-1, 1:4:sqrt(17))
share the same scaffold:

  - A canonically-oriented base right triangle with vertices in
    (small-angle, right-angle, large-angle) order
  - A list of children expressed in the base triangle's local coordinates
  - A ``_map_local`` similarity that places each child inside any parent
    of the same canonical orientation
  - Per-record metadata (kind, tile_family, orientation token, chirality
    token) and a recursive ``_collect`` walk that emits depth-d cells

This module provides:

  - ``ExactPoint`` / ``ExactTriangle`` type aliases over ``Fraction``
  - Stateless ``orientation_token`` and ``chirality_token`` helpers
  - ``ExactSimilaritySubstitution`` dataclass: per-family substitution
    parameters plus ``subdivide`` / ``collect_exact_records`` /
    ``build_patch`` methods that consume them
  - ``SimilaritySplits``: where the tiles lie past the edge of a board

Adding another pinwheel-family substitution (e.g. a 3-prototile variant)
then becomes a single dataclass declaration.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from fractions import Fraction
from functools import cached_property
from typing import Any

from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    ExactPatchRecord,
    patch_from_exact_records,
)

ExactPoint = tuple[Fraction, Fraction]
ExactTriangle = tuple[ExactPoint, ExactPoint, ExactPoint]


def orientation_token(vertices: ExactTriangle) -> str:
    """Return the longest-edge angle (degrees, mod 360) as a string token."""
    edges: list[tuple[Fraction, ExactPoint, ExactPoint]] = []
    for index, start in enumerate(vertices):
        end = vertices[(index + 1) % len(vertices)]
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        edges.append((dx * dx + dy * dy, start, end))
    _, start, end = max(edges, key=lambda item: item[0])
    angle = math.degrees(math.atan2(float(end[1] - start[1]), float(end[0] - start[0])))
    return str(int(round(angle)) % 360)


def chirality_token(vertices: ExactTriangle) -> str:
    """Return "left" if the (small, right, large) ordering is counter-clockwise."""
    (ax, ay), (bx, by), (cx, cy) = vertices
    area_twice = ((bx - ax) * (cy - ay)) - ((cx - ax) * (by - ay))
    return "left" if area_twice >= 0 else "right"


def _subtract(one: ExactPoint, other: ExactPoint) -> ExactPoint:
    return one[0] - other[0], one[1] - other[1]


def _times(one: ExactPoint, other: ExactPoint) -> ExactPoint:
    """Multiply two points as complex numbers, which turns one and scales it."""
    return one[0] * other[0] - one[1] * other[1], one[0] * other[1] + one[1] * other[0]


def _center(vertices: ExactTriangle) -> ExactPoint:
    (ax, ay), (bx, by), (cx, cy) = vertices
    return (ax + bx + cx) / 3, (ay + by + cy) / 3


def _mirror(vertices: ExactTriangle) -> ExactTriangle:
    """Mirror a triangle top to bottom."""
    (ax, ay), (bx, by), (cx, cy) = vertices
    return (ax, -ay), (bx, -by), (cx, -cy)


@dataclass(frozen=True)
class ExactSimilaritySubstitution:
    """Parameterized exact-Fraction substitution for canonical right triangles.

    The base triangle's long leg runs from ``base_triangle[0]`` (small-angle
    vertex) to ``base_triangle[1]`` (right-angle vertex); its short leg runs
    from ``base_triangle[1]`` to ``base_triangle[2]`` (large-angle vertex).
    ``_map_local`` divides the local x-coordinate by the long-leg length, so
    children expressed in local coords with x in ``[0, long_leg]`` and y in
    ``[0, short_leg]`` land inside any parent of the same canonical shape.

    ``children`` is a tuple of ``(kind, local_vertices)`` pairs -- the kind
    label lets families with multiple prototile sizes (e.g. pinwheel-2-1)
    distinguish them.

    ``roots`` is a tuple of depth-0 triangles in *world* coordinates (not
    local). Pairing two roots into a rectangle is the convention used by
    both pinwheel and pinwheel-2-1.
    """

    base_triangle: ExactTriangle
    children: tuple[tuple[str, ExactTriangle], ...]
    roots: tuple[ExactTriangle, ...]
    id_prefix: str
    tile_family: str
    root_kind: str
    inflation_factor: float
    neighbor_mode: str = "segment_overlap"

    @property
    def _long_leg(self) -> Fraction:
        return self.base_triangle[1][0] - self.base_triangle[0][0]

    def map_local(self, parent: ExactTriangle, point: ExactPoint) -> ExactPoint:
        """Map a local-coords point into ``parent``'s world position."""
        (ax, ay), (bx, by), (cx, cy) = parent
        x_value, y_value = point
        delta_x = bx - ax
        delta_y = by - ay
        long_leg = self._long_leg
        return (
            ax + (delta_x * x_value / long_leg) + ((cx - bx) * y_value),
            ay + (delta_y * x_value / long_leg) + ((cy - by) * y_value),
        )

    def subdivide(self, parent: ExactTriangle) -> tuple[tuple[str, ExactTriangle], ...]:
        """Return the kinded children of ``parent`` in world coordinates."""
        return tuple(
            (
                kind,
                (
                    self.map_local(parent, child[0]),
                    self.map_local(parent, child[1]),
                    self.map_local(parent, child[2]),
                ),
            )
            for kind, child in self.children
        )

    def _record(self, path: str, kind: str, vertices: ExactTriangle) -> ExactPatchRecord:
        return {
            "id": f"{self.id_prefix}:{path}",
            "kind": kind,
            "vertices": vertices,
            "tile_family": self.tile_family,
            "orientation_token": orientation_token(vertices),
            "chirality_token": chirality_token(vertices),
        }

    def _collect(
        self,
        kind: str,
        vertices: ExactTriangle,
        remaining_depth: int,
        path: str,
        records: list[ExactPatchRecord],
    ) -> None:
        if remaining_depth <= 0:
            records.append(self._record(path, kind, vertices))
            return
        for index, (child_kind, child_vertices) in enumerate(self.subdivide(vertices)):
            self._collect(
                child_kind, child_vertices, remaining_depth - 1, f"{path}.{index}", records
            )

    def collect_exact_records(self, patch_depth: int) -> tuple[ExactPatchRecord, ...]:
        """Walk the substitution to ``patch_depth`` and return exact-Fraction records."""
        resolved_depth = max(0, int(patch_depth))
        records: list[ExactPatchRecord] = []
        for index, root in enumerate(self.roots):
            self._collect(self.root_kind, root, resolved_depth, f"root{index}", records)
        return tuple(records)

    def build_patch(self, patch_depth: int) -> AperiodicPatch:
        """Build a float-coordinate ``AperiodicPatch`` from the substitution."""
        resolved_depth = max(0, int(patch_depth))
        inflation_scale = self.inflation_factor**resolved_depth
        patch = patch_from_exact_records(
            resolved_depth,
            list(self.collect_exact_records(resolved_depth)),
            float_scale=inflation_scale,
            vertex_precision=None,
            neighbor_mode=self.neighbor_mode,  # type: ignore[arg-type]
        )
        return AperiodicPatch(
            patch_depth=patch.patch_depth,
            width=max(3, patch.width),
            height=max(3, patch.height),
            cells=patch.cells,
        )


@dataclass(frozen=True)
class SimilaritySplits:
    """Where the tiles lie past the edge of a board, for the browser to work out.

    A board's first large tile is also the ``child`` with this index of a still larger
    tile, and so on without end, as in ``aperiodic_split_loop.py``. The tiles lie in ever
    more directions, so they cannot be listed once for each. The browser's list has only
    the tile and its mirror image, seen from their centers, and each piece says how it is
    turned.

    Everything grows and turns such that the child is there again just as the tile was
    before. All places and turns of the pieces are fractions then, for any number of
    splits.
    """

    substitution: ExactSimilaritySubstitution
    child: int

    @property
    def loop(self) -> tuple[int, ...]:
        """Which piece the tile below is, from one large tile to the next."""
        return (self.child,)

    def seed(self, depth: int) -> tuple[ExactTriangle, int]:
        """Return a board's first large tile and how many times it is split."""
        return self.substitution.roots[0], depth

    def split(self, tile: ExactTriangle, _steps: int) -> list[ExactTriangle]:
        return [vertices for _, vertices in self.substitution.subdivide(tile)]

    def outlines(self, tile: ExactTriangle, depth: int) -> list[list[complex]]:
        """Return the corners of a tile, as its only cell, on the board of a depth."""
        scale = self.substitution.inflation_factor**depth
        return [[complex(*corner) * scale for corner in tile]]

    def _turn(self, vertices: ExactTriangle) -> ExactPoint:
        """How a tile is turned, times its size, from the way its long leg points."""
        x, y = _subtract(vertices[1], vertices[0])
        long_leg = self.substitution.base_triangle[1][0]
        return x / long_leg, y / long_leg

    @cached_property
    def _growth(self) -> ExactPoint:
        """What to multiply points by, for the child to be as large and turned as its parent."""
        _, child = self.substitution.children[self.child]
        if chirality_token(child) != chirality_token(self.substitution.base_triangle):
            raise ValueError("The child is a mirror image of its parent.")
        x, y = self._turn(child)
        size = x * x + y * y
        return x / size, -y / size

    def _pieces(self, *, mirrored: bool) -> list[tuple[int, ExactPoint, ExactPoint]]:
        """Return the number, place and turn of each piece, once the tile has grown."""
        base = self.substitution.base_triangle
        middle = _center(_mirror(base) if mirrored else base)
        pieces = []
        for _, child in self.substitution.children:
            placed = _mirror(child) if mirrored else child
            pieces.append(
                (
                    int(chirality_token(placed) == "right"),
                    _times(_subtract(_center(placed), middle), self._growth),
                    _times(self._turn(placed), self._growth),
                )
            )
        return pieces

    def describe_splits(self) -> dict[str, Any]:
        """Return how tiles split, for finding the tile at any place."""
        x, y = map(float, self._growth)
        base = self.substitution.base_triangle
        tiles = []
        for mirrored, tile in enumerate((base, _mirror(base))):
            middle = _center(tile)
            tiles.append(
                {
                    "pieces": [
                        [number, *map(float, place), *map(float, turn)]
                        for number, place, turn in self._pieces(mirrored=bool(mirrored))
                    ],
                    "shape": {
                        "prefix": f"{self.substitution.id_prefix}:{chirality_token(tile)}",
                        "kind": self.substitution.root_kind,
                        "named": [[0, 0]],
                        "outline": [
                            [float(axis) for axis in _subtract(corner, middle)] for corner in tile
                        ],
                    },
                }
            )
        return {"growth": [[x, y], [-y, x]], "tiles": tiles}

    def describe_start(self, depth: int) -> dict[str, Any]:
        """Return where the tiling lies of which the board of this depth is a part."""
        tile, steps = self.seed(depth)
        for _ in range(steps):
            tile = self.split(tile, 1)[self.child]
        scale = self.substitution.inflation_factor**depth
        place = complex(*_center(tile)) * scale
        turn = complex(*self._turn(tile)) * scale
        _, in_larger, _ = self._pieces(mirrored=False)[self.child]
        larger = place - complex(*in_larger) * turn
        shift = larger - complex(*self._growth) * place
        return {
            "start": [[0, place.real, place.imag, turn.real, turn.imag]],
            "shift": [shift.real, shift.imag],
        }


__all__ = [
    "ExactPoint",
    "ExactSimilaritySubstitution",
    "ExactTriangle",
    "SimilaritySplits",
    "chirality_token",
    "orientation_token",
]
