"""Sketch for the type 3 convex pentagon tiling.

Reference:
https://commons.wikimedia.org/wiki/File:P5-type3.svg

Reinhardt (1918). The tile's sides and angles follow
a = b, d = c + e, A = C = D = 120. One length is free; c is 0.3 of d here,
close to the published drawing. Three tiles make a regular hexagon, and all
tiles take the same position. Some corners lie on the sides of other tiles.
The published drawing has the same arrangement, but its hexagons are about 5%
too narrow for the 120 degree angles.
"""

from typing import Any

GEOMETRY = "type-3-pentagonal"
LABEL = "Type 3 Pentagonal"
BASE_EDGE = 52.0
CELL_WIDTH = 122.421768
CELL_HEIGHT = 106.020361
ROW_OFFSET_X = 61.210884
NEIGHBOR_MODE = "segment-overlap"

FACES: list[dict[str, Any]] = [
    {
        "slot": "a00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (122.421768, 70.680241),
            (61.210884, 56.544192),
            (61.210884, 35.34012),
            (122.421768, 0.0),
            (165.269387, 24.738084),
        ),
    },
    {
        "slot": "a01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (0.0, 70.680241),
            (42.847619, 24.738084),
            (61.210884, 35.34012),
            (61.210884, 106.020361),
            (18.363265, 130.758445),
        ),
    },
    {
        "slot": "a02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (122.421768, 70.680241),
            (140.785033, 130.758445),
            (122.421768, 141.360481),
            (61.210884, 106.020361),
            (61.210884, 56.544192),
        ),
    },
]
