"""Shared code for substitution tilings of rhombs with unit sides.

All sides point along powers of z, a turn by ``180/n`` degrees with n odd. A rhomb
stands on its bottom corner, and its sides leave there along ``z**d`` and
``z**(d + a)``. The top angle ``a`` is always odd and ``d`` always even, so only one
of a rhomb's two such corners can be the bottom one. That settles how every rhomb
stands from its place alone, with no marks on the tiles.

Growing by ``2 + 2*cos(180/n)`` replaces a rhomb by whole rhombs. They have its area
but not its outline: they stick out over the upper sides and leave the same room
along the lower ones. Even and odd sides each have one fixed shape, so grown
neighbors still meet exactly.

A corner is six whole numbers, its steps along ``1, z, ..., z**5``, so everything
stays exact until the final coordinates.
"""

from __future__ import annotations

import cmath
import math
from dataclasses import dataclass
from typing import NamedTuple

from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Corner = tuple[int, int, int, int, int, int]

ORIGIN: Corner = (0, 0, 0, 0, 0, 0)
_UNIT: Corner = (1, 0, 0, 0, 0, 0)


class Rhomb(NamedTuple):
    """A rhomb: its top angle, its bottom corner, and the direction of its first side."""

    angle: int
    corner: Corner
    direction: int


def _add(left: Corner, right: Corner) -> Corner:
    a, b, c, d, e, f = (x + y for x, y in zip(left, right, strict=True))
    return (a, b, c, d, e, f)


@dataclass(frozen=True)
class RhombSubstitution:
    """One rule: ``n``, ``z**6`` in lower powers, and the pieces of each rhomb."""

    n: int
    sixth_power: Corner
    kinds: dict[int, str]
    tile_family: str
    children: dict[int, tuple[Rhomb, ...]]
    seed: tuple[Rhomb, ...]

    def turn(self, corner: Corner, steps: int) -> Corner:
        for _ in range(steps % (2 * self.n)):
            a, b, c, d, e, f = corner
            p, q, r, s, t, u = (f * count for count in self.sixth_power)
            corner = (p, a + q, b + r, c + s, d + t, e + u)
        return corner

    def grow(self, corner: Corner) -> Corner:
        """Multiply by ``2 + z + 1/z``."""
        return _add(_add(corner, corner), _add(self.turn(corner, 1), self.turn(corner, -1)))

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
        first = self.turn(_UNIT, rhomb.direction)
        second = self.turn(_UNIT, rhomb.direction + rhomb.angle)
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
