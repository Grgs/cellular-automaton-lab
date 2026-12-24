"""Sketch for the dual of 2-uniform #12 [3^2.6^2; 3^4.6].

Reference:
https://commons.wikimedia.org/wiki/File:2-Co-Uniform_Tilings.png

Columns of hexagons, each cut into two trapezoids, between columns of pentagons.
Each cell stands for one corner of 2-uniform #12 and joins the centers of the
polygons around it, so the coordinates follow exactly from that tiling.
"""

from typing import Any

GEOMETRY = "uniform-2-12-dual"
LABEL = "#12 Dual"
BASE_EDGE = 52.0
CELL_WIDTH = 180.133284
CELL_HEIGHT = 260.0

FACES: list[dict[str, Any]] = [
    {
        "slot": "p00",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (-2.1e-05, 0.0),
            (30.022193, 52.0),
            (15.011086, 78.0),
            (-15.011128, 78.0),
            (-30.022235, 52.0),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "p01",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (90.066621, 0.0),
            (120.088835, 52.0),
            (105.077728, 78.0),
            (75.055514, 78.0),
            (60.044407, 52.0),
        ),
    },
    {
        "slot": "p02",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (30.022193, 52.0),
            (60.044407, 52.0),
            (75.055514, 78.0),
            (45.0333, 130.0),
            (15.011086, 78.0),
        ),
    },
    {
        "slot": "p03",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (120.088835, 52.0),
            (150.111049, 52.0),
            (165.122156, 78.0),
            (135.099942, 130.0),
            (105.077728, 78.0),
        ),
    },
    {
        "slot": "p04",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (45.0333, 130.0),
            (75.055514, 182.0),
            (60.044407, 208.0),
            (30.022193, 208.0),
            (15.011086, 182.0),
        ),
    },
    {
        "slot": "p05",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (135.099942, 130.0),
            (165.122156, 182.0),
            (150.111049, 208.0),
            (120.088835, 208.0),
            (105.077728, 182.0),
        ),
    },
    {
        "slot": "p06",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (-15.011128, 182.0),
            (15.011086, 182.0),
            (30.022193, 208.0),
            (-2.1e-05, 260.0),
            (-30.022235, 208.0),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "p07",
        "kind": "pentagon",
        "prefix": "p",
        "vertices": (
            (75.055514, 182.0),
            (105.077728, 182.0),
            (120.088835, 208.0),
            (90.066621, 260.0),
            (60.044407, 208.0),
        ),
    },
    {
        "slot": "t00",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": ((-2.1e-05, 0.0), (90.066621, 0.0), (60.044407, 52.0), (30.022193, 52.0)),
    },
    {
        "slot": "t01",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": ((90.066621, 0.0), (180.133263, 0.0), (150.111049, 52.0), (120.088835, 52.0)),
    },
    {
        "slot": "t02",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": ((-15.011128, 78.0), (15.011086, 78.0), (45.0333, 130.0), (-45.033342, 130.0)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t03",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": ((75.055514, 78.0), (105.077728, 78.0), (135.099942, 130.0), (45.0333, 130.0)),
    },
    {
        "slot": "t04",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": (
            (-45.033342, 130.0),
            (45.0333, 130.0),
            (15.011086, 182.0),
            (-15.011128, 182.0),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t05",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": (
            (45.0333, 130.0),
            (135.099942, 130.0),
            (105.077728, 182.0),
            (75.055514, 182.0),
        ),
    },
    {
        "slot": "t06",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": ((30.022193, 208.0), (60.044407, 208.0), (90.066621, 260.0), (-2.1e-05, 260.0)),
    },
    {
        "slot": "t07",
        "kind": "trapezoid",
        "prefix": "t",
        "vertices": (
            (120.088835, 208.0),
            (150.111049, 208.0),
            (180.133263, 260.0),
            (90.066621, 260.0),
        ),
    },
]
