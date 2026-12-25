"""Sketch for the type 9 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type9-chiral_coloring.png

Rice (1976 or 1977). The tile's sides and angles follow
b = c = d = e, 2A + C = 360, D + 2E = 360. One angle is free; D is 70 here,
as in the published drawing.
The tiles take two different positions. Slots starting with the same letter hold
tiles in the same position.
"""

from typing import Any

GEOMETRY = "type-9-pentagonal"
LABEL = "Type 9 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 135.128054
CELL_HEIGHT = 256.136301

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (65.437037, 97.529565),
            (50.072235, 153.545372),
            (-2.126989, 128.068151),
            (-17.491792, 72.052343),
            (40.40092, 76.772686),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (107.964947, 148.825029),
            (50.072235, 153.545372),
            (65.437037, 97.529565),
            (117.636262, 72.052343),
            (133.001065, 128.068151),
        ),
    },
    {
        "slot": "a02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (92.600144, 204.840836),
            (150.492857, 200.120494),
            (135.128054, 256.136301),
            (82.92883, 281.613522),
            (67.564027, 225.597715),
        ),
    },
    {
        "slot": "a03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (0.0, 256.136301),
            (15.364803, 200.120494),
            (67.564027, 225.597715),
            (82.92883, 281.613522),
            (25.036117, 276.89318),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (160.164171, 20.756879),
            (175.528974, 76.772686),
            (117.636262, 72.052343),
            (82.92883, 25.477221),
            (135.128054, 0.0),
        ),
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (40.40092, 76.772686),
            (25.036117, 20.756879),
            (82.92883, 25.477221),
            (117.636262, 72.052343),
            (65.437037, 97.529565),
        ),
    },
    {
        "slot": "b02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (133.001065, 128.068151),
            (185.200289, 153.545372),
            (150.492857, 200.120494),
            (92.600144, 204.840836),
            (107.964947, 148.825029),
        ),
    },
    {
        "slot": "b03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (67.564027, 225.597715),
            (15.364803, 200.120494),
            (50.072235, 153.545372),
            (107.964947, 148.825029),
            (92.600144, 204.840836),
        ),
    },
]
