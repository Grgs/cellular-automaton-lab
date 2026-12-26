"""Shared code for substitution tilings of rhombs with unit sides.

All sides point along powers of z, a turn by ``180/n`` degrees with n odd. A rhomb
stands on its bottom corner, and its sides leave there along ``z**d`` and
``z**(d + a)``. The top angle ``a`` is always odd and ``d`` always even, so only one
of a rhomb's two such corners can be the bottom one. That settles how every rhomb
stands from its place alone, with no marks on the tiles.

Growing replaces a rhomb by whole rhombs. They have the grown rhomb's area but not its
outline: they stick out over some sides and leave the same room along others. Even and
odd sides each have one fixed shape, so grown neighbors still meet exactly.

A corner is a few whole numbers, its steps along ``1, z, z**2`` and so on, up to the
last power that the lower ones cannot make. Everything stays exact until the final
coordinates.
"""

from __future__ import annotations

import cmath
import math
from dataclasses import dataclass
from typing import Any, NamedTuple

from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Corner = tuple[int, ...]


class Rhomb(NamedTuple):
    """A rhomb: its top angle, its bottom corner, and the direction of its first side."""

    angle: int
    corner: Corner
    direction: int


def _add(left: Corner, right: Corner) -> Corner:
    return tuple(x + y for x, y in zip(left, right, strict=True))


@dataclass(frozen=True)
class RhombSubstitution:
    """One rule: how much it grows, and the pieces of each rhomb.

    ``next_power`` is the first power of z past a corner's own steps, written in those
    steps. Growing multiplies by the sum of z to each of the ``growth`` powers.
    """

    n: int
    next_power: Corner
    growth: tuple[int, ...]
    kinds: dict[int, str]
    tile_family: str
    children: dict[int, tuple[Rhomb, ...]]
    seed: tuple[Rhomb, ...]

    @property
    def origin(self) -> Corner:
        return (0,) * len(self.next_power)

    def turn(self, corner: Corner, steps: int) -> Corner:
        for _ in range(steps % (2 * self.n)):
            wrapped = tuple(corner[-1] * count for count in self.next_power)
            corner = _add((0, *corner[:-1]), wrapped)
        return corner

    def grow(self, corner: Corner) -> Corner:
        grown = self.origin
        for power in self.growth:
            grown = _add(grown, self.turn(corner, power))
        return grown

    def substitute(self, rhomb: Rhomb) -> tuple[Rhomb, ...]:
        origin = self.grow(rhomb.corner)
        return tuple(
            Rhomb(
                child.angle,
                _add(origin, self.turn(child.corner, rhomb.direction)),
                (rhomb.direction + child.direction) % (2 * self.n),
            )
            for child in self.children[rhomb.angle]
        )

    def outline(self, rhomb: Rhomb) -> tuple[Corner, Corner, Corner, Corner]:
        unit = (1, *self.origin[1:])
        first = self.turn(unit, rhomb.direction)
        second = self.turn(unit, rhomb.direction + rhomb.angle)
        right = _add(rhomb.corner, first)
        return (rhomb.corner, right, _add(right, second), _add(rhomb.corner, second))

    def position(self, corner: Corner) -> complex:
        return sum(
            (
                count * cmath.exp(1j * math.pi * power / self.n)
                for power, count in enumerate(corner)
            ),
            0j,
        )

    def patch(self, depth: int) -> tuple[Rhomb, ...]:
        rhombs = self.seed
        for _ in range(depth):
            rhombs = tuple(child for rhomb in rhombs for child in self.substitute(rhomb))
        return rhombs

    def describe_splits(self) -> dict[str, Any]:
        """Return what decides, at any place, which tile is there.

        Every rhomb is listed once for each way it can be turned. All places are steps,
        so the numbers are whole but for the directions of those steps.
        """
        size = len(self.origin)
        units = [tuple(int(at == power) for at in range(size)) for power in range(size)]
        directions = [self.position(unit) for unit in units]
        rhombs = [
            Rhomb(angle, self.origin, direction)
            for angle in self.kinds
            for direction in range(0, 2 * self.n, 2)
        ]
        places = {(rhomb.angle, rhomb.direction): at for at, rhomb in enumerate(rhombs)}

        def pieces(parts: tuple[Rhomb, ...]) -> list[list[int]]:
            return [[places[part.angle, part.direction], *part.corner] for part in parts]

        return {
            "growth": [list(self.grow(unit)) for unit in units],
            # Rounded, since the last digit of a cosine depends on the platform.
            "directions": [[round(step.real, 15), round(step.imag, 15)] for step in directions],
            "tiles": [
                {
                    "pieces": pieces(self.substitute(rhomb)),
                    "shape": {
                        "prefix": f"{self.kinds[rhomb.angle]}:{rhomb.direction}",
                        "kind": self.kinds[rhomb.angle],
                        "outline": [list(corner) for corner in self.outline(rhomb)],
                    },
                }
                for rhomb in rhombs
            ],
            "start": pieces(self.seed),
        }

    def _record(self, rhomb: Rhomb) -> PatchRecord:
        points = [self.position(corner) for corner in self.outline(rhomb)]
        vertices = tuple(rounded_point((point.real, point.imag)) for point in points)
        centroid = polygon_centroid(tuple(Vec(x, y) for x, y in vertices))
        kind = self.kinds[rhomb.angle]
        return {
            "id": f"{kind}:{rhomb.direction}:{':'.join(map(str, rhomb.corner))}",
            "kind": kind,
            "center": rounded_point((centroid.x, centroid.y)),
            "vertices": vertices,
            "tile_family": self.tile_family,
            "orientation_token": str(rhomb.direction // 2),
        }

    def build(self, patch_depth: int) -> AperiodicPatch:
        depth = max(0, int(patch_depth))
        return patch_from_records(depth, [self._record(rhomb) for rhomb in self.patch(depth)])
