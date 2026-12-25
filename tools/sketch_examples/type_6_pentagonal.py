"""Sketch for the type 6 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type6.png

Kershner (1968). The tile's sides and angles follow
a = d = e, b = c, B + D = 180, 2B = E. One angle is free; B is 40 here,
as in the published drawing.
The tiles take two different positions. Slots starting with the same letter hold
tiles in the same position.
"""

from typing import Any

GEOMETRY = "type-6-pentagonal"
LABEL = "Type 6 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 117.079086
CELL_HEIGHT = 147.811198
LATTICE_SKEW_X = -44.135758

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (58.539543, 69.764711),
            (117.079086, 0.0),
            (117.079086, 91.071362),
            (84.685401, 111.409229),
            (46.79747, 106.16668),
        ),
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (72.943328, 147.811198),
            (14.403785, 217.575909),
            (14.403785, 126.504547),
            (46.79747, 106.16668),
            (84.685401, 111.409229),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (0.0, 91.071362),
            (0.0, 0.0),
            (58.539543, 69.764711),
            (46.79747, 106.16668),
            (14.403785, 126.504547),
        ),
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (131.482871, 126.504547),
            (131.482871, 217.575909),
            (72.943328, 147.811198),
            (84.685401, 111.409229),
            (117.079086, 91.071362),
        ),
    },
]
