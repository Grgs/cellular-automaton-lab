"""Where the tiles of a substitution tiling lie past the edge of its boards.

A board is one large tile, split again and again. It is also a piece of a still larger
tile, and that one of a larger one. ``SplitRule.loop`` says which piece, for one or more
steps, until a tile of the seed's own kind comes up again; from there on the same steps
repeat. Followed upward they give larger and larger tiles around the board, and so the
whole tiling. Followed downward they lead to one small tile, the ``start``, which is
there again each time that everything has grown and been split.

Growing turns and moves that tile. ``describe_splits`` turns it back in each split, and
``describe_start`` gives the ``shift`` that moves it back. The browser does the rest, see
``frontend/standalone/wall-splits.ts``.

Every place is exact. A point is whole numbers of steps along the powers of a rotation by
one ``turns``-th of a circle. Where a larger tile is not a scaled copy of a smaller one, as
for the Hat, a place is several such points: where a tile is now, where it would be after
growing once, and so on. ``growth`` then gives the next of them from those before.

The loop has to be such that the tiles above the seed hold all of the board and reach past
it on every side; ``tests/unit/test_split_loops.py`` checks both.
"""

from __future__ import annotations

import cmath
import math
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from functools import cached_property
from typing import Any, NamedTuple

# Steps along the powers of the rotation; only a board's own shift is not whole.
Steps = tuple[float, ...]

# How the first power that is not a step of its own is made of those that are.
_NEXT_POWER: dict[int, Steps] = {
    4: (-1, 0),
    6: (-1, 1),
    10: (-1, 1, -1, 1),
    12: (-1, 0, 1, 0),
}


def add(one: Steps, other: Steps) -> Steps:
    return tuple(a + b for a, b in zip(one, other, strict=True))


def subtract(one: Steps, other: Steps) -> Steps:
    return tuple(a - b for a, b in zip(one, other, strict=True))


def turn(point: Steps, by: int, turns: int) -> Steps:
    """Turn a point about the origin by a number of ``turns``-ths of a circle."""
    following = _NEXT_POWER[turns]
    for _ in range(by % turns):
        last = point[-1]
        point = add((0, *point[:-1]), tuple(last * step for step in following))
    return point


def unit(power: int, turns: int) -> Steps:
    return turn((1, *[0] * (len(_NEXT_POWER[turns]) - 1)), power, turns)


def times(one: Steps, other: Steps, turns: int) -> Steps:
    """Multiply two points as complex numbers."""
    total: Steps = (0,) * len(one)
    for power, count in enumerate(one):
        total = add(total, tuple(count * step for step in turn(other, power, turns)))
    return total


def mirror(point: Steps, turns: int) -> Steps:
    """Mirror a point top to bottom."""
    total: Steps = (0,) * len(point)
    for power, count in enumerate(point):
        total = add(total, tuple(count * step for step in unit(-power, turns)))
    return total


def walk(sides: Iterable[int], turns: int) -> tuple[Steps, ...]:
    """Return the corners of a tile whose sides are one step long, from their directions."""
    corners: list[Steps] = [(0,) * len(_NEXT_POWER[turns])]
    for side in sides:
        corners.append(add(corners[-1], unit(side, turns)))
    return tuple(corners[:-1])


class Placed(NamedTuple):
    """A tile: mirrored top to bottom if so, then turned, then moved to its place."""

    label: str
    turned: int
    place: Steps
    mirrored: bool = False


@dataclass(frozen=True)
class Shape:
    """One cell that a tile stands for, seen from the tile's own place."""

    name: str
    kind: str
    corners: tuple[Steps, ...]


@dataclass(frozen=True)
class SplitRule:
    """How the tiles of one tiling split, and how its boards lie among them."""

    turns: int
    # The next point of a place is the sum of its own points, each times one of these.
    growth: tuple[Steps, ...]
    # The pieces of each tile once it has grown, seen from its own place.
    pieces: Mapping[str, Sequence[Placed]]
    shapes: Mapping[str, Sequence[Shape]]
    # Which piece the tile below is, from the seed's own kind back to it.
    loop: tuple[int, ...]
    # For a board's depth, one of its large tiles and how many steps it is split in.
    seed: Callable[[int], tuple[Placed, int]]
    # For a board's depth, how the first step lies on it, and whether all is mirrored.
    frame: Callable[[int], tuple[complex, bool]]
    # Whether cells are named by their tile's steps instead of by where they are.
    named_by_steps: bool = False

    @property
    def _rank(self) -> int:
        return len(_NEXT_POWER[self.turns])

    def _points(self, place: Steps) -> list[Steps]:
        return [place[at : at + self._rank] for at in range(0, len(place), self._rank)]

    def _laid(self, place: Steps, by: Placed) -> Steps:
        """Mirror and turn a place as a tile is."""
        points = self._points(place)
        if by.mirrored:
            points = [mirror(point, self.turns) for point in points]
        return tuple(step for point in points for step in turn(point, by.turned, self.turns))

    def grow(self, place: Steps, times_grown: int = 1) -> Steps:
        for _ in range(times_grown):
            points = self._points(place)
            following: Steps = (0,) * self._rank
            for point, factor in zip(points, self.growth, strict=True):
                following = add(following, times(factor, point, self.turns))
            place = (*place[self._rank :], *following)
        return place

    def split(self, tile: Placed, steps: int) -> list[Placed]:
        """Split a tile once that is to be split in this many steps in all."""
        return [
            Placed(
                piece.label,
                (tile.turned + (-piece.turned if tile.mirrored else piece.turned)) % self.turns,
                add(tile.place, self._laid(self.grow(piece.place, steps - 1), tile)),
                tile.mirrored != piece.mirrored,
            )
            for piece in self.pieces[tile.label]
        ]

    def split_fully(self, tile: Placed, steps: int) -> list[Placed]:
        tiles = [tile]
        for left in range(steps, 0, -1):
            tiles = [piece for tile in tiles for piece in self.split(tile, left)]
        return tiles

    def _round(self, tile: Placed, passed: int) -> Placed:
        """Follow the loop once around from a tile that has gone this far along it."""
        length = len(self.loop)
        for step in range(length):
            tile = self.split(tile, length - step)[self.loop[(passed + step) % length]]
        return tile

    def start(self, depth: int) -> tuple[Placed, Steps]:
        """Return the tile of a board that is always there again, and how it is moved back."""
        tile, steps = self.seed(depth)
        for step in range(steps):
            tile = self.split(tile, steps - step)[self.loop[step % len(self.loop)]]
        nowhere = tile._replace(place=(0,) * len(tile.place))
        again = self._round(nowhere, steps)
        if again.label != tile.label or again.mirrored != tile.mirrored:
            raise ValueError("The loop does not lead back to the same kind of tile.")
        if (again.turned - tile.turned) % self.turns != self._turned:
            raise ValueError("The loop does not turn tiles alike at every depth.")
        larger = subtract(tile.place, self._turned_back(again.place))
        return tile, subtract(larger, self._grown_and_turned_back(tile.place))

    @cached_property
    def _turned(self) -> int:
        """How far one time around the loop turns a tile."""
        tile, _ = self.seed(0)
        nowhere = tile._replace(place=(0,) * len(tile.place))
        return (self._round(nowhere, 0).turned - tile.turned) % self.turns

    def _turned_back(self, place: Steps) -> Steps:
        return self._laid(place, Placed("", -self._turned, ()))

    def _grown_and_turned_back(self, place: Steps) -> Steps:
        return self._turned_back(self.grow(place, len(self.loop)))

    @cached_property
    def _numbers(self) -> dict[Placed, int]:
        """The tiles of the browser's list, by the first cell of each: all that can occur."""
        first, _ = self.start(0)
        # On deeper boards the start is turned further, by as much for each time around.
        found = [
            Placed(first.label, turned, (0,) * len(first.place), first.mirrored)
            for turned in range(self.turns)
            if (turned - first.turned) % math.gcd(self._turned, self.turns) == 0
        ]
        numbers: dict[Placed, int] = {}
        count = 0
        for tile in found:
            if tile not in numbers:
                numbers[tile] = count
                count += len(self.shapes[tile.label])
                found += [
                    piece._replace(place=tile.place) for piece in self._pieces_turned_back(tile)
                ]
        return numbers

    def _pieces_turned_back(self, tile: Placed) -> list[Placed]:
        return [
            piece._replace(
                turned=(piece.turned - self._turned) % self.turns,
                place=self._turned_back(piece.place),
            )
            for piece in self.split_fully(tile, len(self.loop))
        ]

    def _listed(self, tile: Placed) -> list[list[float]]:
        """Return a tile's cells as the browser reads them."""
        first = self._numbers[tile._replace(place=(0,) * len(tile.place))]
        return [[first + at, *tile.place] for at in range(len(self.shapes[tile.label]))]

    def _shape(self, tile: Placed, shape: Shape) -> dict[str, Any]:
        rest = (0,) * (len(tile.place) - self._rank)
        outline = [[*self._laid(corner, tile), *rest] for corner in shape.corners]
        hand = "m" if tile.mirrored else ""
        return {
            "prefix": f"{shape.name}:{hand}{tile.turned}",
            "kind": shape.kind,
            **({} if self.named_by_steps else {"named": outline[:1]}),
            "outline": outline,
        }

    def describe_splits(self) -> dict[str, Any]:
        """Return how tiles split, for finding the tile at any place.

        Where a tile stands for several cells, the first of them has all the pieces.
        """
        size = self._rank * len(self.growth)
        units = (tuple(int(at == step) for at in range(size)) for step in range(size))
        tiles = []
        for tile in self._numbers:
            pieces = [
                cell for piece in self._pieces_turned_back(tile) for cell in self._listed(piece)
            ]
            tiles += [
                {"pieces": [] if at else pieces, "shape": self._shape(tile, shape)}
                for at, shape in enumerate(self.shapes[tile.label])
            ]
        return {
            "growth": [list(self._grown_and_turned_back(one)) for one in units],
            "tiles": tiles,
        }

    def step(self, power: int, depth: int) -> complex:
        """Return where a step along one power leads on the board of a depth."""
        first, mirrored = self.frame(depth)
        angle = 2 * math.pi * power / self.turns
        return first * cmath.exp(-1j * angle if mirrored else 1j * angle)

    def describe_start(self, depth: int) -> dict[str, Any]:
        """Return where the tiling lies of which the board of this depth is a part."""
        tile, shift = self.start(depth)
        steps = [self.step(power, depth) for power in range(self._rank)]
        rest = [[0, 0]] * (self._rank * (len(self.growth) - 1))
        return {
            "directions": [*([step.real, step.imag] for step in steps), *rest],
            "start": self._listed(tile),
            "shift": list(shift),
        }

    def position(self, point: Steps, depth: int) -> complex:
        """Return where a place, or a corner, is on the board of a depth."""
        return sum(
            (count * self.step(power, depth) for power, count in enumerate(point[: self._rank])),
            0j,
        )

    def outlines(self, tile: Placed, depth: int) -> list[list[complex]]:
        """Return the corners of a tile's cells on the board of a depth."""
        at = self.position(tile.place, depth)
        return [
            [at + self.position(self._laid(corner, tile), depth) for corner in shape.corners]
            for shape in self.shapes[tile.label]
        ]
