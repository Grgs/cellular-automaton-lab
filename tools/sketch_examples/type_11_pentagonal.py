"""Sketch for the type 11 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type11_chiral_coloring.png

Rice (1976 or 1977). The tile's sides and angles follow
2a + c = d = e, A = 90, 2B + C = 360, C + E = 180. One angle is free; B is 150
here, as in the published drawing.
The tiles take two different positions, and some corners
lie on the sides of other tiles. Slots starting with the same letter hold
tiles in the same position.
The same tile also fits together in other ways, one of them with the hexagon
grid's neighbors. This is the published arrangement.
"""

from typing import Any

GEOMETRY = "type-11-pentagonal"
LABEL = "Type 11 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 182.5
CELL_HEIGHT = 189.659563
NEIGHBOR_MODE = "segment-overlap"

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (91.25, 94.829782),
            (18.25, 94.829782),
            (-18.25, 31.609927),
            (18.25, 31.609927),
            (100.375, 79.024818),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (191.625, 79.024818),
            (109.5, 126.439709),
            (73.0, 126.439709),
            (109.5, 63.219854),
            (182.5, 63.219854),
        ),
    },
    {
        "slot": "a02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (-9.125, 173.8546),
            (73.0, 126.439709),
            (109.5, 126.439709),
            (73.0, 189.659563),
            (0.0, 189.659563),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "a03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (91.25, 158.049636),
            (164.25, 158.049636),
            (200.75, 221.26949),
            (164.25, 221.26949),
            (82.125, 173.8546),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (82.125, -15.804963),
            (164.25, 31.609927),
            (182.5, 63.219854),
            (109.5, 63.219854),
            (73.0, 0.0),
        ),
        "repeat_y_extra": 1,
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (100.375, 79.024818),
            (18.25, 31.609927),
            (0.0, 0.0),
            (73.0, 0.0),
            (109.5, 63.219854),
        ),
    },
    {
        "slot": "b02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (200.75, 94.829782),
            (164.25, 158.049636),
            (91.25, 158.049636),
            (109.5, 126.439709),
            (191.625, 79.024818),
        ),
    },
    {
        "slot": "b03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (-18.25, 158.049636),
            (18.25, 94.829782),
            (91.25, 94.829782),
            (73.0, 126.439709),
            (-9.125, 173.8546),
        ),
        "repeat_x_extra": 1,
    },
]
