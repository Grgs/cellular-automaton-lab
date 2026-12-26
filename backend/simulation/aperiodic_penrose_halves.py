"""The splitting that Penrose P2 and the Robinson triangles share.

Cutting every kite and dart of Penrose P2, or every rhomb of Penrose P3, down the middle
gives triangles that split into whole smaller ones: a large triangle into two large ones
and a small one, and a small triangle into one of each. A triangle and its mirror image
split into mirror images, so its three corners, in a fixed order, say all there is to know.

Growing by the golden mean also gives the tiling half a turn here, see ``grow``. The
tiles around the middle take turns between two arrangements, so two of these steps make
one split. With another half turn after each split, the first arrangement is there again,
and each patch continues the one before.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, NamedTuple

from backend.simulation.aperiodic_golden_triangles import (
    DIRECTIONS,
    ORIGIN,
    STEPS,
    UNITS,
    Corner,
    add,
    grow,
    position,
)


class Half(NamedTuple):
    """Half of a Penrose tile. Which corner is which depends on the tiling and the kind."""

    kind: str
    first: Corner
    second: Corner
    third: Corner


def shrink(side: Corner) -> Corner:
    """Divide by the golden mean, which is the same as multiplying by it less one."""
    return add(add(ORIGIN, grow(side), -1), side, -1)


def along(start: Corner, end: Corner) -> Corner:
    """The point that divides a side by the golden mean, nearer to its end."""
    return add(start, shrink(add(end, start, -1)))


def direction_of(start: Corner, end: Corner) -> int:
    """Where a side leads, in tenths of a turn."""
    step = position(end) - position(start)
    return round(math.atan2(step.imag, step.real) / (math.pi / 5)) % DIRECTIONS


@dataclass(frozen=True)
class HalfRule:
    """How a tiling's halves split, given a half that has grown by the golden mean."""

    cut: Callable[[Half], tuple[Half, ...]]
    # The halves around the middle, before an even and an odd number of steps.
    even: tuple[Half, ...]
    odd: tuple[Half, ...]

    def step(self, half: Half) -> tuple[Half, ...]:
        kind, *corners = half
        first, second, third = map(grow, corners)
        return self.cut(Half(kind, first, second, third))

    def split(self, half: Half) -> tuple[Half, ...]:
        """Two steps, and half a turn."""
        return tuple(
            Half(kind, *(add(ORIGIN, corner, -1) for corner in corners))
            for part in self.step(half)
            for kind, *corners in self.step(part)
        )

    def halves(self, depth: int) -> tuple[Half, ...]:
        """The patch after a number of steps. All patches are parts of one tiling."""
        halves = self.even
        if depth % 2:
            halves = tuple(piece for half in self.odd for piece in self.step(half))
        for _ in range(depth // 2):
            halves = tuple(piece for half in halves for piece in self.split(half))
        return halves

    def describe_splits(
        self, shape_of: Callable[[Half], Mapping[str, Any] | None]
    ) -> dict[str, Any]:
        """Return what decides, at any place, which tile is there.

        Halves are listed once for each way they lie, and their places count steps to the
        first corner, as in a tile's id. A half without a shape stands for no tile itself.
        """
        listed: list[Half] = []
        places: dict[Half, int] = {}

        def place(half: Half) -> list[int]:
            """The number of a half in the list, which grows as new ones turn up, and its place."""
            kind, first, second, third = half
            own = Half(kind, ORIGIN, add(second, first, -1), add(third, first, -1))
            if own not in places:
                places[own] = len(listed)
                listed.append(own)
            return [places[own], *first]

        start = [place(half) for half in self.even]
        tiles: list[dict[str, Any]] = []
        # The list grows on the way, until every half's pieces are in it.
        for half in listed:
            shape = shape_of(half)
            tiles.append(
                {
                    "pieces": [place(piece) for piece in self.split(half)],
                    **({"shape": shape} if shape else {}),
                }
            )
        return {
            "growth": [list(add(ORIGIN, grow(grow(unit)), -1)) for unit in UNITS],
            "directions": [[step.real, step.imag] for step in STEPS],
            "tiles": tiles,
            "start": start,
        }
