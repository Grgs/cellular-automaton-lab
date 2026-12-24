"""Sketch for 3-uniform #9 (3^2.4.12; 3.4.3.12; 3.12^2).

Reference:
https://commons.wikimedia.org/wiki/File:3-uniform_9.svg

The corners are the exact integer coordinates published by Soto Sanchez et al.
(https://chequesoto.info/tilings.html), and give the tiling in the drawing.

Rows of dodecagons, each half a step from the last, with squares and triangles
between the rows.
"""

from typing import Any

GEOMETRY = "uniform-3-9-32412-34312-3122"
LABEL = "3-uniform #9 (3^2.4.12; 3.4.3.12; 3.12^2)"
BASE_EDGE = 52.0
CELL_WIDTH = 194.066642
CELL_HEIGHT = 440.133284

FACES: list[dict[str, Any]] = [
    {
        "slot": "t00",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((45.033321, 26.0), (0.0, 0.0), (45.033321, -26.0)),
        "repeat_y_extra": 1,
    },
    {
        "slot": "t01",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((142.066642, 0.0), (97.033321, 26.0), (97.033321, -26.0)),
        "repeat_y_extra": 1,
    },
    {
        "slot": "t02",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((45.033321, 26.0), (0.0, 52.0), (0.0, 0.0)),
    },
    {
        "slot": "t03",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((142.066642, 52.0), (97.033321, 26.0), (142.066642, 0.0)),
    },
    {
        "slot": "t04",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((194.066642, 52.0), (168.066642, 97.033321), (142.066642, 52.0)),
    },
    {
        "slot": "t05",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((194.066642, 194.066642), (142.066642, 194.066642), (168.066642, 149.033321)),
    },
    {
        "slot": "t06",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((45.033321, 220.066642), (0.0, 246.066642), (0.0, 194.066642)),
    },
    {
        "slot": "t07",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((142.066642, 246.066642), (97.033321, 220.066642), (142.066642, 194.066642)),
    },
    {
        "slot": "t08",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((45.033321, 272.066642), (0.0, 246.066642), (45.033321, 220.066642)),
    },
    {
        "slot": "t09",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((142.066642, 246.066642), (97.033321, 272.066642), (97.033321, 220.066642)),
    },
    {
        "slot": "t10",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((97.033321, 272.066642), (71.033321, 317.099963), (45.033321, 272.066642)),
    },
    {
        "slot": "t11",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((97.033321, 414.133284), (45.033321, 414.133284), (71.033321, 369.099963)),
    },
    {
        "slot": "s12",
        "kind": "square",
        "prefix": "s",
        "vertices": ((97.033321, 26.0), (45.033321, 26.0), (45.033321, -26.0), (97.033321, -26.0)),
        "repeat_y_extra": 1,
    },
    {
        "slot": "s13",
        "kind": "square",
        "prefix": "s",
        "vertices": ((194.066642, 52.0), (142.066642, 52.0), (142.066642, 0.0), (194.066642, 0.0)),
    },
    {
        "slot": "s14",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (194.066642, 246.066642),
            (142.066642, 246.066642),
            (142.066642, 194.066642),
            (194.066642, 194.066642),
        ),
    },
    {
        "slot": "s15",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (97.033321, 272.066642),
            (45.033321, 272.066642),
            (45.033321, 220.066642),
            (97.033321, 220.066642),
        ),
    },
    {
        "slot": "d16",
        "kind": "dodecagon",
        "prefix": "d",
        "vertices": (
            (168.066642, 149.033321),
            (142.066642, 194.066642),
            (97.033321, 220.066642),
            (45.033321, 220.066642),
            (0.0, 194.066642),
            (-26.0, 149.033321),
            (-26.0, 97.033321),
            (0.0, 52.0),
            (45.033321, 26.0),
            (97.033321, 26.0),
            (142.066642, 52.0),
            (168.066642, 97.033321),
        ),
        "repeat_x_extra": 1,
    },
    {
        "slot": "d17",
        "kind": "dodecagon",
        "prefix": "d",
        "vertices": (
            (71.033321, 369.099963),
            (45.033321, 414.133284),
            (0.0, 440.133284),
            (-52.0, 440.133284),
            (-97.033321, 414.133284),
            (-123.033321, 369.099963),
            (-123.033321, 317.099963),
            (-97.033321, 272.066642),
            (-52.0, 246.066642),
            (0.0, 246.066642),
            (45.033321, 272.066642),
            (71.033321, 317.099963),
        ),
        "repeat_x_extra": 1,
    },
]
