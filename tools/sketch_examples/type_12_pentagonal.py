"""Sketch for the type 12 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type12-chiral_coloring.png

Rice (1976 or 1977). The tile's sides and angles follow
2a = d = c + e, A = 90, 2B + C = 360, C + E = 180. One angle is free; B is 154
here, as in the published drawing. Some corners lie on the sides of other
tiles.
The tiles take two different positions. Slots starting with the same letter hold
tiles in the same position.
"""

from typing import Any

GEOMETRY = "type-12-pentagonal"
LABEL = "Type 12 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 158.404517
CELL_HEIGHT = 218.498819
NEIGHBOR_MODE = "segment-overlap"

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (0.0, 0.0),
            (45.738115, 28.580346),
            (76.198343, 77.326901),
            (-12.766204, 67.976351),
            (-23.701855, 37.930897),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (121.936458, 105.907248),
            (76.198343, 77.326901),
            (45.738115, 28.580346),
            (134.702662, 37.930897),
            (145.638313, 67.976351),
        ),
    },
    {
        "slot": "a02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (66.436054, 147.180307),
            (55.500404, 177.22576),
            (-33.464143, 186.576311),
            (-3.003915, 137.829756),
            (42.734199, 109.24941),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "a03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (55.500404, 177.22576),
            (66.436054, 147.180307),
            (155.400602, 137.829756),
            (124.940374, 186.576311),
            (79.202259, 215.156657),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (201.138716, 109.24941),
            (155.400602, 137.829756),
            (98.234603, 143.838144),
            (145.638313, 67.976351),
            (177.436861, 71.318513),
        ),
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (98.234603, 143.838144),
            (66.436054, 147.180307),
            (19.032344, 71.318513),
            (76.198343, 77.326901),
            (121.936458, 105.907248),
        ),
    },
    {
        "slot": "b02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (23.701855, 180.567922),
            (55.500404, 177.22576),
            (102.904114, 253.087554),
            (45.738115, 247.079165),
            (0.0, 218.498819),
        ),
    },
    {
        "slot": "b03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (79.202259, 215.156657),
            (124.940374, 186.576311),
            (182.106372, 180.567922),
            (134.702662, 256.429716),
            (102.904114, 253.087554),
        ),
    },
]
