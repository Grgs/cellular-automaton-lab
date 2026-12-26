from __future__ import annotations

import unittest

from backend.simulation.aperiodic_dodecagonal_square_triangle import (
    build_dodecagonal_square_triangle_patch,
    describe_splits,
)

Place = tuple[int, ...]


class DescribedSplitsTests(unittest.TestCase):
    def test_splitting_the_middle_gives_every_tile_once(self) -> None:
        # Large tiles share the pieces on their sides, but here each has only one owner.
        described = describe_splits()
        growth, tiles = described["growth"], described["tiles"]

        def grow(place: Place) -> Place:
            return tuple(
                sum(steps * row[axis] for steps, row in zip(place, growth, strict=True))
                for axis in range(len(place))
            )

        placed: list[tuple[int, Place]] = [
            (tile, tuple(place)) for tile, *place in described["start"]
        ]
        for _ in range(3):
            larger = placed
            placed = [
                (piece, tuple(map(sum, zip(grow(place), offset, strict=True))))
                for tile, place in larger
                for piece, *offset in tiles[tile]["pieces"]
            ]
            # The tiles in the middle are there again.
            self.assertLessEqual({*larger[: len(described["start"])]}, {*placed})

        names = [
            ":".join(map(str, (tiles[tile]["shape"]["prefix"], *place))) for tile, place in placed
        ]
        self.assertEqual(len(set(names)), len(names))
        board = {cell.id for cell in build_dodecagonal_square_triangle_patch(24).cells}
        self.assertLessEqual(board, set(names))


if __name__ == "__main__":
    unittest.main()
