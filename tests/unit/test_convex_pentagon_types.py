"""The installed pentagon types obey the published rules for their sides and angles.

Rules: https://en.wikipedia.org/wiki/Pentagonal_tiling. Side a runs from corner E to
corner A, side b from A to B, and so on.
"""

from __future__ import annotations

import math
import unittest
from collections.abc import Callable, Sequence

from backend.simulation.periodic_face_tilings import get_periodic_face_tiling_descriptor

Rule = Callable[[Sequence[float], Sequence[float]], tuple[float, ...]]


def _type_10(sides: Sequence[float], angles: Sequence[float]) -> tuple[float, ...]:
    a, b, c, _, e = sides
    A, B, C, _, E = angles
    return (a - b, a - c - e, A - 90, B + E - 180, B + 2 * C - 360)


def _type_11(sides: Sequence[float], angles: Sequence[float]) -> tuple[float, ...]:
    a, _, c, d, e = sides
    A, B, C, _, E = angles
    return (2 * a + c - d, d - e, A - 90, 2 * B + C - 360, C + E - 180)


def _type_13(sides: Sequence[float], angles: Sequence[float]) -> tuple[float, ...]:
    a, _, _, d, e = sides
    A, B, _, D, E = angles
    return (d - 2 * a, d - 2 * e, B - 90, E - 90, 2 * A + D - 360)


def _type_15(sides: Sequence[float], angles: Sequence[float]) -> tuple[float, ...]:
    a, b, c, _, e = sides
    A, B, C, D, E = angles
    return (a - c, a - e, b - 2 * a, A - 150, B - 60, C - 135, D - 105, E - 90)


# The rule, and how many different positions the tiles take.
TYPES: dict[str, tuple[Rule, int]] = {
    "type-10-pentagonal": (_type_10, 3),
    "type-11-pentagonal": (_type_11, 2),
    "type-13-pentagonal": (_type_13, 2),
    "type-15-pentagonal": (_type_15, 3),
}


def _obeys(vertices: Sequence[tuple[float, float]], rule: Rule) -> bool:
    """Whether some way of naming the corners A to E makes the rule hold."""
    points = [complex(x, y) for x, y in vertices]
    for ring in (points, points[::-1]):
        for start in range(5):
            corner = [ring[(start + i) % 5] for i in range(5)]
            sides = [abs(corner[i] - corner[i - 1]) for i in range(5)]
            angles = []
            for i in range(5):
                back, ahead = corner[i - 1] - corner[i], corner[(i + 1) % 5] - corner[i]
                cosine = (back * ahead.conjugate()).real / abs(back) / abs(ahead)
                angles.append(math.degrees(math.acos(cosine)))
            if all(abs(value) < 1e-4 for value in rule(sides, angles)):
                return True
    return False


class ConvexPentagonTypeTests(unittest.TestCase):
    def test_every_tile_obeys_its_published_rule(self) -> None:
        for geometry, (rule, positions) in TYPES.items():
            with self.subTest(geometry=geometry):
                faces = get_periodic_face_tiling_descriptor(geometry).build_faces(2, 2)
                for face in faces:
                    self.assertTrue(_obeys(face.vertices, rule), face.slot)
                self.assertEqual(len({face.slot[0] for face in faces}), positions)

    def test_the_rules_tell_the_types_apart(self) -> None:
        for geometry in TYPES:
            vertices = get_periodic_face_tiling_descriptor(geometry).build_faces(1, 1)[0].vertices
            obeyed = [name for name, (rule, _) in TYPES.items() if _obeys(vertices, rule)]
            self.assertEqual(obeyed, [geometry])


if __name__ == "__main__":
    unittest.main()
