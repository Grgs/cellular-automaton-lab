"""Sketch for 2-uniform #15 variant 2 (3^6; 3^3.4^2).

Reference:
https://commons.wikimedia.org/wiki/File:2-uniform_n15.svg

Three rows of triangles alternate with one row of squares.
`triangular-square-2uniform` (#14) has two rows of triangles instead.
"""

from typing import Any

GEOMETRY = "uniform-2-15-v2-36-33344"
LABEL = "2-uniform #15 variant 2 (3^6; 3^3.4^2)"
BASE_EDGE = 52.0
CELL_WIDTH = 208.0
CELL_HEIGHT = 374.199926

FACES: list[dict[str, Any]] = [
    {
        "slot": "t00",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 45.033321), (0.0, 0.0), (52.0, 0.0)),
    },
    {
        "slot": "t01",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 45.033321), (52.0, 0.0), (104.0, 0.0)),
    },
    {
        "slot": "t02",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 45.033321), (104.0, 0.0), (156.0, 0.0)),
    },
    {
        "slot": "t03",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 45.033321), (156.0, 0.0), (208.0, 0.0)),
    },
    {
        "slot": "t04",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 45.033321), (-26.0, 45.033321), (0.0, 0.0)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t05",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 45.033321), (26.0, 45.033321), (52.0, 0.0)),
    },
    {
        "slot": "t06",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 45.033321), (78.0, 45.033321), (104.0, 0.0)),
    },
    {
        "slot": "t07",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 45.033321), (130.0, 45.033321), (156.0, 0.0)),
    },
    {
        "slot": "t08",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((0.0, 142.066642), (-26.0, 97.033321), (26.0, 97.033321)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t09",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 142.066642), (26.0, 97.033321), (78.0, 97.033321)),
    },
    {
        "slot": "t10",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 142.066642), (78.0, 97.033321), (130.0, 97.033321)),
    },
    {
        "slot": "t11",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 142.066642), (130.0, 97.033321), (182.0, 97.033321)),
    },
    {
        "slot": "t12",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 142.066642), (0.0, 142.066642), (26.0, 97.033321)),
    },
    {
        "slot": "t13",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 142.066642), (52.0, 142.066642), (78.0, 97.033321)),
    },
    {
        "slot": "t14",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 142.066642), (104.0, 142.066642), (130.0, 97.033321)),
    },
    {
        "slot": "t15",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((208.0, 142.066642), (156.0, 142.066642), (182.0, 97.033321)),
    },
    {
        "slot": "t16",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 187.099963), (0.0, 142.066642), (52.0, 142.066642)),
    },
    {
        "slot": "t17",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 187.099963), (52.0, 142.066642), (104.0, 142.066642)),
    },
    {
        "slot": "t18",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 187.099963), (104.0, 142.066642), (156.0, 142.066642)),
    },
    {
        "slot": "t19",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 187.099963), (156.0, 142.066642), (208.0, 142.066642)),
    },
    {
        "slot": "t20",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 187.099963), (-26.0, 187.099963), (0.0, 142.066642)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t21",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 187.099963), (26.0, 187.099963), (52.0, 142.066642)),
    },
    {
        "slot": "t22",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 187.099963), (78.0, 187.099963), (104.0, 142.066642)),
    },
    {
        "slot": "t23",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 187.099963), (130.0, 187.099963), (156.0, 142.066642)),
    },
    {
        "slot": "t24",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((0.0, 232.133284), (-26.0, 187.099963), (26.0, 187.099963)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t25",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 232.133284), (26.0, 187.099963), (78.0, 187.099963)),
    },
    {
        "slot": "t26",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 232.133284), (78.0, 187.099963), (130.0, 187.099963)),
    },
    {
        "slot": "t27",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 232.133284), (130.0, 187.099963), (182.0, 187.099963)),
    },
    {
        "slot": "t28",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 232.133284), (0.0, 232.133284), (26.0, 187.099963)),
    },
    {
        "slot": "t29",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 232.133284), (52.0, 232.133284), (78.0, 187.099963)),
    },
    {
        "slot": "t30",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 232.133284), (104.0, 232.133284), (130.0, 187.099963)),
    },
    {
        "slot": "t31",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((208.0, 232.133284), (156.0, 232.133284), (182.0, 187.099963)),
    },
    {
        "slot": "t32",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 329.166605), (0.0, 284.133284), (52.0, 284.133284)),
    },
    {
        "slot": "t33",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 329.166605), (52.0, 284.133284), (104.0, 284.133284)),
    },
    {
        "slot": "t34",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 329.166605), (104.0, 284.133284), (156.0, 284.133284)),
    },
    {
        "slot": "t35",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 329.166605), (156.0, 284.133284), (208.0, 284.133284)),
    },
    {
        "slot": "t36",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((26.0, 329.166605), (-26.0, 329.166605), (0.0, 284.133284)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t37",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((78.0, 329.166605), (26.0, 329.166605), (52.0, 284.133284)),
    },
    {
        "slot": "t38",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((130.0, 329.166605), (78.0, 329.166605), (104.0, 284.133284)),
    },
    {
        "slot": "t39",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((182.0, 329.166605), (130.0, 329.166605), (156.0, 284.133284)),
    },
    {
        "slot": "t40",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((0.0, 374.199926), (-26.0, 329.166605), (26.0, 329.166605)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "t41",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 374.199926), (26.0, 329.166605), (78.0, 329.166605)),
    },
    {
        "slot": "t42",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 374.199926), (78.0, 329.166605), (130.0, 329.166605)),
    },
    {
        "slot": "t43",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 374.199926), (130.0, 329.166605), (182.0, 329.166605)),
    },
    {
        "slot": "t44",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((52.0, 374.199926), (0.0, 374.199926), (26.0, 329.166605)),
    },
    {
        "slot": "t45",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((104.0, 374.199926), (52.0, 374.199926), (78.0, 329.166605)),
    },
    {
        "slot": "t46",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((156.0, 374.199926), (104.0, 374.199926), (130.0, 329.166605)),
    },
    {
        "slot": "t47",
        "kind": "triangle",
        "prefix": "t",
        "vertices": ((208.0, 374.199926), (156.0, 374.199926), (182.0, 329.166605)),
    },
    {
        "slot": "s48",
        "kind": "square",
        "prefix": "s",
        "vertices": ((26.0, 97.033321), (-26.0, 97.033321), (-26.0, 45.033321), (26.0, 45.033321)),
        "repeat_x_extra": 1,
    },
    {
        "slot": "s49",
        "kind": "square",
        "prefix": "s",
        "vertices": ((78.0, 97.033321), (26.0, 97.033321), (26.0, 45.033321), (78.0, 45.033321)),
    },
    {
        "slot": "s50",
        "kind": "square",
        "prefix": "s",
        "vertices": ((130.0, 97.033321), (78.0, 97.033321), (78.0, 45.033321), (130.0, 45.033321)),
    },
    {
        "slot": "s51",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (182.0, 97.033321),
            (130.0, 97.033321),
            (130.0, 45.033321),
            (182.0, 45.033321),
        ),
    },
    {
        "slot": "s52",
        "kind": "square",
        "prefix": "s",
        "vertices": ((52.0, 284.133284), (0.0, 284.133284), (0.0, 232.133284), (52.0, 232.133284)),
    },
    {
        "slot": "s53",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (104.0, 284.133284),
            (52.0, 284.133284),
            (52.0, 232.133284),
            (104.0, 232.133284),
        ),
    },
    {
        "slot": "s54",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (156.0, 284.133284),
            (104.0, 284.133284),
            (104.0, 232.133284),
            (156.0, 232.133284),
        ),
    },
    {
        "slot": "s55",
        "kind": "square",
        "prefix": "s",
        "vertices": (
            (208.0, 284.133284),
            (156.0, 284.133284),
            (156.0, 232.133284),
            (208.0, 232.133284),
        ),
    },
]
