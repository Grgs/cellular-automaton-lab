"""Sketch for 2-uniform #9 (3.4.6.4; 3^2.4.3.4).

Reference:
https://commons.wikimedia.org/wiki/File:2-uniform_n9.svg

This is the truncated hexagonal tiling with each dodecagon cut into a hexagon,
six squares, and six triangles, turned so that triangles meet triangles across
the dodecagon edges. In `uniform-2-8-3464-33344` squares meet squares instead.
"""

from typing import Any

GEOMETRY = "uniform-2-9-3464-33434"
LABEL = "2-uniform #9 (3.4.6.4; 3^2.4.3.4)"
BASE_EDGE = 52.0
CELL_WIDTH = 194.066642
CELL_HEIGHT = 336.133284

FACES: list[dict[str, Any]] = [
    {
        "slot": "t00",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((97.033321, 26.0), (52.0, 0.0), (97.033321, -26.0)),
        "repeat_y_extra": 1,
    },
    {
        "slot": "t01",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((194.066642, 0.0), (149.033321, 26.0), (149.033321, -26.0)),
        "repeat_y_extra": 1,
    },
    {
        "slot": "t02",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((97.033321, 26.0), (52.0, 52.0), (52.0, 0.0)),
    },
    {
        "slot": "t03",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((194.066642, 52.0), (149.033321, 26.0), (194.066642, 0.0)),
    },
    {
        "slot": "t04",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((149.033321, 26.0), (123.033321, 71.033321), (97.033321, 26.0)),
    },
    {
        "slot": "t05",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((123.033321, 123.033321), (78.0, 97.033321), (123.033321, 71.033321)),
    },
    {
        "slot": "t06",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((168.066642, 97.033321), (123.033321, 123.033321), (123.033321, 71.033321)),
    },
    {
        "slot": "t07",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((149.033321, 168.066642), (97.033321, 168.066642), (123.033321, 123.033321)),
    },
    {
        "slot": "t08",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((97.033321, 168.066642), (52.0, 194.066642), (52.0, 142.066642)),
    },
    {
        "slot": "t09",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((194.066642, 194.066642), (149.033321, 168.066642), (194.066642, 142.066642)),
    },
    {
        "slot": "t10",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((97.033321, 220.066642), (52.0, 194.066642), (97.033321, 168.066642)),
    },
    {
        "slot": "t11",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((194.066642, 194.066642), (149.033321, 220.066642), (149.033321, 168.066642)),
    },
    {
        "slot": "t12",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 194.066642), (26.0, 239.099963), (0.0, 194.066642)),
    },
    {
        "slot": "t13",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 291.099963), (-19.033321, 265.099963), (26.0, 239.099963)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t14",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((71.033321, 265.099963), (26.0, 291.099963), (26.0, 239.099963)),
    },
    {
        "slot": "t15",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 336.133284), (0.0, 336.133284), (26.0, 291.099963)),
    },
    {
        "slot": "s16",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (149.033321, 26.0),
            (97.033321, 26.0),
            (97.033321, -26.0),
            (149.033321, -26.0),
        ),
        "repeat_y_extra": 1,
    },
    {
        "slot": "s17",
        "kind": "square",
        "prefix": "s",
        "vertices": ((52.0, 52.0), (0.0, 52.0), (0.0, 0.0), (52.0, 0.0)),
    },
    {
        "slot": "s18",
        "kind": "square",
        "prefix": "s",
        "vertices": ((123.033321, 71.033321), (78.0, 97.033321), (52.0, 52.0), (97.033321, 26.0)),
    },
    {
        "slot": "s19",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (194.066642, 52.0),
            (168.066642, 97.033321),
            (123.033321, 71.033321),
            (149.033321, 26.0),
        ),
    },
    {
        "slot": "s20",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (123.033321, 123.033321),
            (97.033321, 168.066642),
            (52.0, 142.066642),
            (78.0, 97.033321),
        ),
    },
    {
        "slot": "s21",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (194.066642, 142.066642),
            (149.033321, 168.066642),
            (123.033321, 123.033321),
            (168.066642, 97.033321),
        ),
    },
    {
        "slot": "s22",
        "kind": "square",
        "prefix": "s",
        "vertices": ((52.0, 194.066642), (0.0, 194.066642), (0.0, 142.066642), (52.0, 142.066642)),
    },
    {
        "slot": "s23",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (149.033321, 220.066642),
            (97.033321, 220.066642),
            (97.033321, 168.066642),
            (149.033321, 168.066642),
        ),
    },
    {
        "slot": "s24",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (26.0, 239.099963),
            (-19.033321, 265.099963),
            (-45.033321, 220.066642),
            (0.0, 194.066642),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "s25",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (97.033321, 220.066642),
            (71.033321, 265.099963),
            (26.0, 239.099963),
            (52.0, 194.066642),
        ),
    },
    {
        "slot": "s26",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (26.0, 291.099963),
            (0.0, 336.133284),
            (-45.033321, 310.133284),
            (-19.033321, 265.099963),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "s27",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (97.033321, 310.133284),
            (52.0, 336.133284),
            (26.0, 291.099963),
            (71.033321, 265.099963),
        ),
    },
    {
        "slot": "h28",
        "kind": "hexagon",
        "prefix": "h",
        "vertices": (
            (78.0, 97.033321),
            (52.0, 142.066642),
            (0.0, 142.066642),
            (-26.0, 97.033321),
            (0.0, 52.0),
            (52.0, 52.0),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "h29",
        "kind": "hexagon",
        "prefix": "h",
        "vertices": (
            (175.033321, 265.099963),
            (149.033321, 310.133284),
            (97.033321, 310.133284),
            (71.033321, 265.099963),
            (97.033321, 220.066642),
            (149.033321, 220.066642),
        ),
    },
]
