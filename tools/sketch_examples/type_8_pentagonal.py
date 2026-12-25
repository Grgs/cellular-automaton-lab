"""Sketch for the type 8 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type8-chiral_coloring.png

Kershner (1968). The tile's sides and angles follow
b = c = d = e, 2B + C = 360, D + 2E = 360. One angle is free; B is 112 here,
as in the published drawing.
The tiles take two different positions. Slots starting with the same letter hold
tiles in the same position.
"""

from typing import Any

GEOMETRY = "type-8-pentagonal"
LABEL = "Type 8 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 167.323149
CELL_HEIGHT = 206.85243

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (132.442218, 51.713107),
            (84.267628, 70.523256),
            (83.661575, 18.810148),
            (119.148559, -18.810148),
            (167.323149, 0.0),
        ),
        "repeat_y_extra": 1,
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (84.267628, 70.523256),
            (132.442218, 51.713107),
            (133.048271, 103.426215),
            (97.561286, 141.046511),
            (49.386696, 122.236363),
        ),
    },
    {
        "slot": "a02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (-34.274878, 103.426215),
            (13.899712, 84.616067),
            (49.386696, 122.236363),
            (48.780643, 173.949471),
            (0.606053, 155.139322),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "a03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (83.661575, 225.662578),
            (35.486985, 244.472726),
            (0.0, 206.85243),
            (0.606053, 155.139322),
            (48.780643, 173.949471),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (167.323149, 0.0),
            (202.810134, 37.620296),
            (181.222861, 84.616067),
            (133.048271, 103.426215),
            (132.442218, 51.713107),
        ),
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (49.386696, 122.236363),
            (13.899712, 84.616067),
            (35.486985, 37.620296),
            (83.661575, 18.810148),
            (84.267628, 70.523256),
        ),
    },
    {
        "slot": "b02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (167.929202, 155.139322),
            (167.323149, 206.85243),
            (119.148559, 188.042282),
            (97.561286, 141.046511),
            (133.048271, 103.426215),
        ),
    },
    {
        "slot": "b03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (48.780643, 173.949471),
            (49.386696, 122.236363),
            (97.561286, 141.046511),
            (119.148559, 188.042282),
            (83.661575, 225.662578),
        ),
    },
]
