"""Sketch for 2-uniform #6 variant 2 (3.4^2.6; 3.6.3.6).

Reference:
https://commons.wikimedia.org/wiki/File:2-uniform_n6.svg

Rows of hexagons and triangles alternate with single rows of squares, and each
hexagon row sits half a step from the last. In `uniform-2-7-v1-3426-3636` the
hexagon rows line up instead.

The reference drawing repeats one row without that shift, about halfway down.
That is a slip in the drawing: the shift has to alternate throughout for the
tiling to have only two kinds of vertex.
"""

from typing import Any

GEOMETRY = "uniform-2-6-v2-3426-3636"
LABEL = "2-uniform #6 variant 2 (3.4^2.6; 3.6.3.6)"
BASE_EDGE = 52.0
CELL_WIDTH = 208.0
CELL_HEIGHT = 284.133284

FACES: list[dict[str, Any]] = [
    {
        "slot": "t00",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 97.033321), (0.0, 52.0), (52.0, 52.0)),
    },
    {
        "slot": "t01",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 97.033321), (104.0, 52.0), (156.0, 52.0)),
    },
    {
        "slot": "t02",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 142.066642), (0.0, 142.066642), (26.0, 97.033321)),
    },
    {
        "slot": "t03",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 142.066642), (104.0, 142.066642), (130.0, 97.033321)),
    },
    {
        "slot": "t04",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 239.099963), (52.0, 194.066642), (104.0, 194.066642)),
    },
    {
        "slot": "t05",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 239.099963), (156.0, 194.066642), (208.0, 194.066642)),
    },
    {
        "slot": "t06",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 284.133284), (52.0, 284.133284), (78.0, 239.099963)),
    },
    {
        "slot": "t07",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((208.0, 284.133284), (156.0, 284.133284), (182.0, 239.099963)),
    },
    {
        "slot": "s08",
        "kind": "square",
        "prefix": "s",
        "vertices": ((52.0, 52.0), (0.0, 52.0), (0.0, 0.0), (52.0, 0.0)),
    },
    {
        "slot": "s09",
        "kind": "square",
        "prefix": "s",
        "vertices": ((104.0, 52.0), (52.0, 52.0), (52.0, 0.0), (104.0, 0.0)),
    },
    {
        "slot": "s10",
        "kind": "square",
        "prefix": "s",
        "vertices": ((156.0, 52.0), (104.0, 52.0), (104.0, 0.0), (156.0, 0.0)),
    },
    {
        "slot": "s11",
        "kind": "square",
        "prefix": "s",
        "vertices": ((208.0, 52.0), (156.0, 52.0), (156.0, 0.0), (208.0, 0.0)),
    },
    {
        "slot": "s12",
        "kind": "square",
        "prefix": "s",
        "vertices": ((52.0, 194.066642), (0.0, 194.066642), (0.0, 142.066642), (52.0, 142.066642)),
    },
    {
        "slot": "s13",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (104.0, 194.066642),
            (52.0, 194.066642),
            (52.0, 142.066642),
            (104.0, 142.066642),
        ),
    },
    {
        "slot": "s14",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (156.0, 194.066642),
            (104.0, 194.066642),
            (104.0, 142.066642),
            (156.0, 142.066642),
        ),
    },
    {
        "slot": "s15",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (208.0, 194.066642),
            (156.0, 194.066642),
            (156.0, 142.066642),
            (208.0, 142.066642),
        ),
    },
    {
        "slot": "h16",
        "kind": "hexagon",
        "prefix": "h",
        "vertices": (
            (0.0, 142.066642),
            (-52.0, 142.066642),
            (-78.0, 97.033321),
            (-52.0, 52.0),
            (0.0, 52.0),
            (26.0, 97.033321),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "h17",
        "kind": "hexagon",
        "prefix": "h",
        "vertices": (
            (104.0, 142.066642),
            (52.0, 142.066642),
            (26.0, 97.033321),
            (52.0, 52.0),
            (104.0, 52.0),
            (130.0, 97.033321),
        ),
    },
    {
        "slot": "h18",
        "kind": "hexagon",
        "prefix": "h",
        "vertices": (
            (52.0, 284.133284),
            (0.0, 284.133284),
            (-26.0, 239.099963),
            (0.0, 194.066642),
            (52.0, 194.066642),
            (78.0, 239.099963),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "h19",
        "kind": "hexagon",
        "prefix": "h",
        "vertices": (
            (156.0, 284.133284),
            (104.0, 284.133284),
            (78.0, 239.099963),
            (104.0, 194.066642),
            (156.0, 194.066642),
            (182.0, 239.099963),
        ),
    },
]
