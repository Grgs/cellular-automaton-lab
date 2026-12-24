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
CELL_WIDTH = 150.136892
CELL_HEIGHT = 172.897721
LATTICE_SKEW_X = -59.625845
NEIGHBOR_MODE = "segment-overlap"

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (48.980349, 53.258435),
            (0.0, 0.0),
            (11.727736, -18.482742),
            (59.625845, -22.760829),
            (102.238784, 4.278087),
        ),
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (53.258435, 101.156544),
            (102.238783, 154.414979),
            (90.511047, 172.897721),
            (42.612939, 177.175808),
            (0.0, 150.136892),
        ),
    },
    {
        "slot": "b00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (65.092157, 38.440839),
            (102.238784, 4.278087),
            (150.136892, 0.0),
            (164.954488, 16.111809),
            (126.187838, 77.207489),
        ),
    },
    {
        "slot": "b01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (37.146627, 115.97414),
            (0.0, 150.136892),
            (-47.898109, 154.414979),
            (-62.715705, 138.30317),
            (-23.949054, 77.207489),
        ),
    },
    {
        "slot": "c00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (14.817596, 16.111809),
            (48.980349, 53.258435),
            (53.258435, 101.156544),
            (37.146627, 115.97414),
            (-23.949054, 77.207489),
        ),
    },
    {
        "slot": "c01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (87.421187, 138.30317),
            (53.258435, 101.156544),
            (48.980349, 53.258435),
            (65.092157, 38.440839),
            (126.187838, 77.207489),
        ),
    },
]
