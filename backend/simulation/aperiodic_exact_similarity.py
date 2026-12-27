"""Shared substitution helper for pinwheel-family generators.

Both ``aperiodic_pinwheel.py`` (Conway-Radin pinwheel, 1:2:sqrt(5)) and
``aperiodic_pinwheel_2_1.py`` (Bielefeld pinwheel-2-1, two sizes of one
triangle) share the same scaffold. The first is worked out in exact fractions.
The sides of the second are not fractions of each other, so it uses floats.

  - A canonically-oriented base right triangle with vertices in
    (small-angle, right-angle, large-angle) order
  - A list of children expressed in the base triangle's local coordinates
  - A ``_map_local`` similarity that places each child inside any parent
    of the same canonical orientation
  - Per-record metadata (kind, tile_family, orientation token, chirality
    token) and a recursive ``_collect`` walk that emits depth-d cells

This module provides:

  - ``ExactPoint`` / ``ExactTriangle`` type aliases over ``Fraction``, and
    ``Point`` / ``Triangle`` for those that may hold floats instead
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
from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field
from fractions import Fraction
from functools import cached_property
from typing import Any, cast

from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    ExactPatchRecord,
    PatchRecord,
    Vec,
    patch_from_exact_records,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

ExactPoint = tuple[Fraction, Fraction]
ExactTriangle = tuple[ExactPoint, ExactPoint, ExactPoint]
Point = tuple[Fraction | float, Fraction | float]
Triangle = tuple[Point, Point, Point]


def orientation_token(vertices: Triangle) -> str:
    """Return the longest-edge angle (degrees, mod 360) as a string token."""
    edges: list[tuple[Fraction | float, Point, Point]] = []
    for index, start in enumerate(vertices):
        end = vertices[(index + 1) % len(vertices)]
        dx = end[0] - start[0]
        dy = end[1] - start[1]
        edges.append((dx * dx + dy * dy, start, end))
    _, start, end = max(edges, key=lambda item: item[0])
    angle = math.degrees(math.atan2(float(end[1] - start[1]), float(end[0] - start[0])))
    return str(int(round(angle)) % 360)


def chirality_token(vertices: Triangle) -> str:
    """Return "left" if the (small, right, large) ordering is counter-clockwise."""
    (ax, ay), (bx, by), (cx, cy) = vertices
    area_twice = ((bx - ax) * (cy - ay)) - ((cx - ax) * (by - ay))
    return "left" if area_twice >= 0 else "right"


def _subtract(one: Point, other: Point) -> Point:
    return one[0] - other[0], one[1] - other[1]


def _times(one: Point, other: Point) -> Point:
    """Multiply two points as complex numbers, which turns one and scales it."""
    return one[0] * other[0] - one[1] * other[1], one[0] * other[1] + one[1] * other[0]


def _center(vertices: Triangle) -> Point:
    (ax, ay), (bx, by), (cx, cy) = vertices
    return (ax + bx + cx) / 3, (ay + by + cy) / 3


def _mirror(vertices: Triangle) -> Triangle:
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

    ``grows`` names the kinds of smaller tiles that do not split but become a
    tile of another kind, which is the same triangle a step later. Every other
    kind splits into ``children``.

    ``roots`` is a tuple of depth-0 triangles in *world* coordinates (not
    local). Pairing two roots into a rectangle is the convention used by
    both pinwheel and pinwheel-2-1.
    """

    base_triangle: Triangle
    children: tuple[tuple[str, Triangle], ...]
    roots: tuple[Triangle, ...]
    id_prefix: str
    tile_family: str
    root_kind: str
    inflation_factor: float
    neighbor_mode: str = "segment_overlap"
    grows: Mapping[str, str] = field(default_factory=dict)

    @property
    def _long_leg(self) -> Fraction | float:
        return self.base_triangle[1][0] - self.base_triangle[0][0]

    def map_local(self, parent: Triangle, point: Point) -> Point:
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

    def subdivide(self, parent: Triangle) -> tuple[tuple[str, Triangle], ...]:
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

    def tiles(self, patch_depth: int) -> Iterator[tuple[str, str, Triangle]]:
        """Yield the path, kind and corners of every tile, before the patch is scaled up."""

        def split(path: str, kind: str, tile: Triangle, steps: int) -> Iterator[Any]:
            if steps == 0:
                yield path, kind, tile
                return
            grown = self.grows.get(kind)
            pieces = self.subdivide(tile) if grown is None else ((grown, tile),)
            for index, (piece_kind, piece) in enumerate(pieces):
                yield from split(f"{path}.{index}", piece_kind, piece, steps - 1)

        for index, root in enumerate(self.roots):
            yield from split(f"root{index}", self.root_kind, root, max(0, int(patch_depth)))

    def collect_exact_records(self, patch_depth: int) -> tuple[ExactPatchRecord, ...]:
        """Walk the substitution to ``patch_depth`` and return exact-Fraction records."""
        return tuple(
            {
                "id": f"{self.id_prefix}:{path}",
                "kind": kind,
                "vertices": cast(ExactTriangle, vertices),
                "tile_family": self.tile_family,
                "orientation_token": orientation_token(vertices),
                "chirality_token": chirality_token(vertices),
            }
            for path, kind, vertices in self.tiles(patch_depth)
        )

    def _float_records(self, patch_depth: int, scale: float) -> Iterator[PatchRecord]:
        for path, kind, tile in self.tiles(patch_depth):
            vertices = tuple((float(x) * scale, float(y) * scale) for x, y in tile)
            yield {
                "id": f"{self.id_prefix}:{path}",
                "kind": kind,
                "center": rounded_point(polygon_centroid(tuple(Vec(x, y) for x, y in vertices))),
                "vertices": vertices,
                "tile_family": self.tile_family,
                "orientation_token": orientation_token(tile),
                "chirality_token": chirality_token(tile),
            }

    def build_patch(self, patch_depth: int) -> AperiodicPatch:
        """Build a float-coordinate ``AperiodicPatch`` from the substitution."""
        resolved_depth = max(0, int(patch_depth))
        inflation_scale = self.inflation_factor**resolved_depth
        if isinstance(self._long_leg, Fraction):
            patch = patch_from_exact_records(
                resolved_depth,
                list(self.collect_exact_records(resolved_depth)),
                float_scale=inflation_scale,
                vertex_precision=None,
                neighbor_mode=self.neighbor_mode,  # type: ignore[arg-type]
            )
        else:
            patch = patch_from_records(
                resolved_depth,
                list(self._float_records(resolved_depth, inflation_scale)),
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
    each kind of tile and its mirror image, seen from their centers, and each piece says
    how it is turned.

    Everything grows and turns such that the child is there again just as the tile was
    before. Where the triangle's sides are fractions, so are then all places and turns of
    the pieces, for any number of splits.
    """

    substitution: ExactSimilaritySubstitution
    child: int

    @property
    def loop(self) -> tuple[int, ...]:
        """Which piece the tile below is, from one large tile to the next."""
        return (self.child,)

    def seed(self, depth: int) -> tuple[Triangle, int]:
        """Return a board's first large tile and how many times it is split."""
        return self.substitution.roots[0], depth

    def split(self, tile: Triangle, _steps: int) -> list[Triangle]:
        return [vertices for _, vertices in self.substitution.subdivide(tile)]

    def outlines(self, tile: Triangle, depth: int) -> list[list[complex]]:
        """Return the corners of a tile, as its only cell, on the board of a depth."""
        scale = self.substitution.inflation_factor**depth
        return [[complex(*corner) * scale for corner in tile]]

    def _turn(self, vertices: Triangle) -> Point:
        """How a tile is turned, times its size, from the way its long leg points."""
        x, y = _subtract(vertices[1], vertices[0])
        long_leg = self.substitution.base_triangle[1][0]
        return x / long_leg, y / long_leg

    @cached_property
    def _growth(self) -> Point:
        """What to multiply points by, for the child to be as large and turned as its parent."""
        _, child = self.substitution.children[self.child]
        if chirality_token(child) != chirality_token(self.substitution.base_triangle):
            raise ValueError("The child is a mirror image of its parent.")
        x, y = self._turn(child)
        size = x * x + y * y
        return x / size, -y / size

    @cached_property
    def _kinds(self) -> tuple[str, ...]:
        """The kinds of tiles, the largest first."""
        return self.substitution.root_kind, *self.substitution.grows

    def _size(self, kind: str) -> Fraction | float:
        """How large a kind of tile is beside the largest."""
        if kind == self.substitution.root_kind:
            return Fraction(1)
        child = next(child for own, child in self.substitution.children if own == kind)
        return math.hypot(*_times(self._turn(child), self._growth))

    def _pieces(self, *, mirrored: bool) -> list[tuple[int, Point, Point]]:
        """Return the number, place and turn of each piece, once the largest tile has grown."""
        base = self.substitution.base_triangle
        middle = _center(_mirror(base) if mirrored else base)
        pieces = []
        for kind, child in self.substitution.children:
            placed = _mirror(child) if mirrored else child
            x, y = _times(self._turn(placed), self._growth)
            size = self._size(kind)
            pieces.append(
                (
                    self._number(kind, mirrored=chirality_token(placed) == "right"),
                    _times(_subtract(_center(placed), middle), self._growth),
                    (x / size, y / size),
                )
            )
        return pieces

    def _number(self, kind: str, *, mirrored: bool) -> int:
        """The place of a tile in the browser's list."""
        return 2 * self._kinds.index(kind) + int(mirrored)

    def _pieces_of(self, kind: str, *, mirrored: bool) -> list[tuple[int, Point, Point]]:
        grown = self.substitution.grows.get(kind)
        if grown is None:
            return self._pieces(mirrored=mirrored)
        larger = self._size(kind) / self._size(grown)
        x, y = self._growth
        return [(self._number(grown, mirrored=mirrored), (0, 0), (x * larger, y * larger))]

    def describe_splits(self) -> dict[str, Any]:
        """Return how tiles split, for finding the tile at any place."""
        x, y = map(float, self._growth)
        base = self.substitution.base_triangle
        tiles = []
        for kind in self._kinds:
            size = self._size(kind)
            prefix = self.substitution.id_prefix if kind == self._kinds[0] else kind
            for mirrored, tile in enumerate((base, _mirror(base))):
                middle = _center(tile)
                tiles.append(
                    {
                        "pieces": [
                            [number, *map(float, place), *map(float, turn)]
                            for number, place, turn in self._pieces_of(
                                kind, mirrored=bool(mirrored)
                            )
                        ],
                        "shape": {
                            "prefix": f"{prefix}:{chirality_token(tile)}",
                            "kind": kind,
                            "named": [[0, 0]],
                            "outline": [
                                [float(axis * size) for axis in _subtract(corner, middle)]
                                for corner in tile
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
    "Point",
    "SimilaritySplits",
    "Triangle",
    "chirality_token",
    "orientation_token",
]
