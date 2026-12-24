"""Regular tilings of the hyperbolic plane, drawn in the Poincare disk.

``{p,q}`` has regular ``p``-gons, ``q`` at each corner. A board is a middle tile and
whole rings around it; a tile's ring is how many steps it is from the middle.

A *flag* is a tile, one of its sides, and one end of that side. Each of its three
parts is a vector, and three moves change one part and keep the others:

- the side's other end: ``corner -> P * side - corner``
- the tile's other side at that corner: ``side -> corner + tile - side``
- the tile across the side: ``tile -> Q * side - tile``

with ``P = 4 cos(pi/p)**2`` and ``Q = 4 cos(pi/q)**2``. These are the reflections of
the ``(2, p, q)`` triangle group (Coxeter, *Regular Polytopes*), scaled so that no
other factors appear. Starting from one flag, every corner and tile gets exact
coordinates: whole-number combinations of powers of ``2 cos(2 pi/n)``. Two tiles are
the same, or neighbors, only when these say so. Positions are rounded for drawing only.

Tiles shrink toward the rim, and each keeps its number whatever the board's size.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from functools import cached_property
from typing import NamedTuple

# A whole-number combination of 1, x, x**2, ... for the tiling's x = 2 cos(2 pi/n).
Number = tuple[int, ...]
# Coordinates along the starting flag's corner, side and tile.
Vector = tuple[Number, Number, Number]
Point = tuple[float, float]

DISK_RADIUS = 10.0
_COORDINATE_PRECISION = 6

# x**d as a combination of lower powers of x = 2 cos(2 pi/n), for each n where x is
# not a whole number. These are the minimal polynomials of x.
_REDUCTIONS: dict[int, Number] = {
    5: (1, -1),
    7: (1, 2, -1),
    8: (2, 0),
}
_WHOLE_SQUARES = {3: 1, 4: 2, 6: 3}


class Flag(NamedTuple):
    corner: Vector
    side: Vector
    tile: Vector


@dataclass(frozen=True)
class HyperbolicTile:
    ring: int
    # Its place in the order the tiles of its ring were found.
    number: int
    center: Point
    corners: tuple[Point, ...]
    # Positions in the list of tiles, in order around the tile.
    neighbors: tuple[int, ...]


def _add(left: Vector, right: Vector) -> Vector:
    a, b, c = (
        tuple(x + y for x, y in zip(one, other, strict=True))
        for one, other in zip(left, right, strict=True)
    )
    return (a, b, c)


def _subtract(left: Vector, right: Vector) -> Vector:
    a, b, c = (
        tuple(x - y for x, y in zip(one, other, strict=True))
        for one, other in zip(left, right, strict=True)
    )
    return (a, b, c)


@dataclass(frozen=True)
class RegularTiling:
    """The tiling ``{sides, around}``: polygons with ``sides`` sides, ``around`` at a corner."""

    sides: int
    around: int

    @cached_property
    def _root(self) -> int:
        """The n of x = 2 cos(2 pi/n); 1, so that x is whole, when both factors are."""
        roots = {n for n in (self.sides, self.around) if n not in _WHOLE_SQUARES}
        if (self.sides - 2) * (self.around - 2) <= 4 or len(roots) > 1 or roots - set(_REDUCTIONS):
            raise ValueError(f"{{{self.sides},{self.around}}} is not a supported tiling.")
        return roots.pop() if roots else 1

    @property
    def _degree(self) -> int:
        return len(_REDUCTIONS.get(self._root, (0,)))

    def _whole(self, value: int) -> Number:
        return (value, *([0] * (self._degree - 1)))

    def _times_x(self, number: Number) -> Number:
        *lower, highest = number
        reduction = _REDUCTIONS[self._root]
        return tuple(
            shifted + highest * factor
            for shifted, factor in zip((0, *lower), reduction, strict=True)
        )

    def _scale(self, vector: Vector, count: int) -> Vector:
        """Multiply by ``4 cos(pi/count)**2``, which is ``2 + 2 cos(2 pi/count)``."""
        whole = _WHOLE_SQUARES.get(count)

        def scaled(number: Number) -> Number:
            if whole is not None:
                return tuple(whole * part for part in number)
            return tuple(
                2 * part + turned
                for part, turned in zip(number, self._times_x(number), strict=True)
            )

        corner, side, tile = vector
        return (scaled(corner), scaled(side), scaled(tile))

    @cached_property
    def start(self) -> Flag:
        one, zero = self._whole(1), self._whole(0)
        return Flag((one, zero, zero), (zero, one, zero), (zero, zero, one))

    def other_end(self, flag: Flag) -> Flag:
        return flag._replace(corner=_subtract(self._scale(flag.side, self.sides), flag.corner))

    def other_side(self, flag: Flag) -> Flag:
        return flag._replace(side=_subtract(_add(flag.corner, flag.tile), flag.side))

    def across(self, flag: Flag) -> Flag:
        return flag._replace(tile=_subtract(self._scale(flag.side, self.around), flag.tile))

    def around_tile(self, flag: Flag) -> tuple[Flag, ...]:
        """One flag for each side of the flag's tile, in order around it."""
        flags = [flag]
        for _ in range(self.sides - 1):
            flags.append(self.other_side(self.other_end(flags[-1])))
        return tuple(flags)

    @cached_property
    def _axes(self) -> tuple[tuple[float, float, float], ...]:
        """The starting flag as points ``(x, y, t)`` of the hyperboloid, up to length.

        The middle tile is centered on the disk, with its starting side at the bottom.
        """
        half_side = math.pi / self.sides
        # The right triangle between a tile's center, a side's middle and its end.
        cosh_side = math.cos(math.pi / self.around) / math.sin(half_side)
        cosh_corner = 1 / (math.tan(half_side) * math.tan(math.pi / self.around))
        sinh_side = math.sqrt(cosh_side**2 - 1)
        sinh_corner = math.sqrt(cosh_corner**2 - 1)
        corner = 2 * math.cos(half_side) ** 2 * cosh_side / cosh_corner
        tile = 2 * math.cos(math.pi / self.around) ** 2 / cosh_side
        return (
            (
                corner * sinh_corner * math.sin(half_side),
                corner * sinh_corner * math.cos(half_side),
                corner * cosh_corner,
            ),
            (0.0, sinh_side, cosh_side),
            (0.0, 0.0, tile),
        )

    def position(self, vector: Vector) -> Point:
        """Where a vector is in the disk, with y growing downward."""
        base = 2 * math.cos(2 * math.pi / self._root)
        weights = [
            sum(part * base**power for power, part in enumerate(number)) for number in vector
        ]
        x, y, t = (
            sum(weight * axis[index] for weight, axis in zip(weights, self._axes, strict=True))
            for index in range(3)
        )
        scale = DISK_RADIUS / (t + math.sqrt(t * t - x * x - y * y))
        # Adding zero turns -0.0 into 0.0.
        return (
            round(x * scale, _COORDINATE_PRECISION) + 0.0,
            round(y * scale, _COORDINATE_PRECISION) + 0.0,
        )

    def tiles(self, rings: int) -> tuple[HyperbolicTile, ...]:
        """The middle tile and ``rings`` rings around it, nearest first."""
        found: dict[Vector, int] = {self.start.tile: 0}
        flags = [self.start]
        ring_of = [0]
        for index, flag in enumerate(flags):
            if ring_of[index] == rings:
                break
            for side in self.around_tile(flag):
                next_flag = self.across(side)
                if next_flag.tile not in found:
                    found[next_flag.tile] = len(flags)
                    flags.append(next_flag)
                    ring_of.append(ring_of[index] + 1)
        first_in_ring = {ring: ring_of.index(ring) for ring in set(ring_of)}
        tiles = []
        for index, flag in enumerate(flags):
            sides = self.around_tile(flag)
            beside = (found.get(self.across(side).tile) for side in sides)
            tiles.append(
                HyperbolicTile(
                    ring=ring_of[index],
                    number=index - first_in_ring[ring_of[index]],
                    center=self.position(flag.tile),
                    corners=tuple(self.position(side.corner) for side in sides),
                    neighbors=tuple(neighbor for neighbor in beside if neighbor is not None),
                )
            )
        return tuple(tiles)


def disk_distance(left: Point, right: Point) -> float:
    """The hyperbolic distance between two points of the disk."""
    (ax, ay), (bx, by) = left, right
    apart = (ax - bx) ** 2 + (ay - by) ** 2
    square = DISK_RADIUS**2
    room = (square - ax * ax - ay * ay) * (square - bx * bx - by * by)
    return math.acosh(1 + 2 * square * apart / room)


def disk_point(east: float, south: float) -> Point:
    """The point reached from the middle by walking straight for the length of a step."""
    distance = math.hypot(east, south)
    if distance == 0:
        return (0.0, 0.0)
    scale = DISK_RADIUS * math.tanh(distance / 2) / distance
    return (east * scale, south * scale)
