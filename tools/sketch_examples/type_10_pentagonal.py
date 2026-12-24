"""Sketch for the type 10 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type10.svg

James (1975). The tile's sides and angles follow
a = b = c + e, A = 90, B + E = 180, B + 2C = 360. One angle is free; B is 105
here, close to the published drawing.
The tiles take three different positions, and some corners
lie on the sides of other tiles. Slots starting with the same letter hold
tiles in the same position.
The published drawing has the same arrangement, but its corners are slightly
off the rule: the two angles that must add up to 180 add up to about 174.
"""

from typing import Any

GEOMETRY = "type-10-pentagonal"
LABEL = "Type 10 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 150.13689245
CELL_HEIGHT = 172.89772096
LATTICE_SKEW_X = -59.62584465
NEIGHBOR_MODE = "segment-overlap"

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (48.98034854, 53.25843507),
            (0.0, 0.0),
            (11.72773581, -18.48274199),
            (59.62584465, -22.76082851),
            (102.23878361, 4.27808653),
        ),
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (53.25843507, 101.1565439),
            (102.23878361, 154.41497897),
            (90.5110478, 172.89772096),
            (42.61293896, 177.17580749),
            (0.0, 150.13689245),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (65.09215708, 38.44083862),
            (102.23878361, 4.27808653),
            (150.13689245, 0.0),
            (164.95448889, 16.11180854),
            (126.18783803, 77.20748949),
        ),
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (37.14662653, 115.97414035),
            (0.0, 150.13689245),
            (-47.89810884, 154.41497897),
            (-62.71570529, 138.30317043),
            (-23.94905442, 77.20748949),
        ),
    },
    {
        "slot": "c00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (14.81759644, 16.11180854),
            (48.98034854, 53.25843507),
            (53.25843507, 101.1565439),
            (37.14662653, 115.97414035),
            (-23.94905442, 77.20748949),
        ),
    },
    {
        "slot": "c01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (87.42118716, 138.30317043),
            (53.25843507, 101.1565439),
            (48.98034854, 53.25843507),
            (65.09215708, 38.44083862),
            (126.18783803, 77.20748949),
        ),
    },
]
