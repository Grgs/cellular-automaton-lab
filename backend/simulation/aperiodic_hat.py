from __future__ import annotations

import math
from collections.abc import Callable, Mapping
from dataclasses import dataclass

from backend.simulation.aperiodic_family_manifest import HAT_KIND, HAT_TILE_FAMILY
from backend.simulation.aperiodic_split_loop import Placed, Shape, SplitRule, Steps, add, turn
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
)

_SQRT12 = math.sqrt(12.0)
_OUTPUT_SCALE = 0.44


@dataclass(frozen=True)
class _MetaEdge:
    kind: str
    turn: int


@dataclass(frozen=True)
class _PlacedMetatile:
    meta: str
    turn: int
    dist: tuple[_MetaEdge, ...]


@dataclass(frozen=True)
class _HatEdge:
    kind: str
    turn: int


@dataclass(frozen=True)
class _PlacedHat:
    dist: tuple[_MetaEdge, ...]
    turn: int
    flipped: bool
    shift: int


def _meta_edge(kind: str, turn: int) -> _MetaEdge:
    return _MetaEdge(kind, turn)


def _hat_edge(kind: str, turn: int) -> _HatEdge:
    return _HatEdge(kind, turn)


_META_H = "H"
_META_T = "T"
_META_P = "P"
_META_F = "F"

_HAT_TEMPLATE: tuple[_HatEdge, ...] = (
    _hat_edge("T1", -1),
    _hat_edge("T1", 1),
    _hat_edge("T2", 4),
    _hat_edge("T2", 6),
    _hat_edge("T1", 3),
    _hat_edge("T1", 5),
    _hat_edge("T2", 8),
    _hat_edge("T2", 6),
    _hat_edge("T1", 9),
    _hat_edge("T1", 7),
    _hat_edge("T2", 10),
    _hat_edge("T3", 12),
    _hat_edge("T2", 14),
)
_FLIPPED_HAT_TEMPLATE: tuple[_HatEdge, ...] = (
    _hat_edge("T2", -2),
    _hat_edge("T3", 0),
    _hat_edge("T2", 2),
    _hat_edge("T1", 5),
    _hat_edge("T1", 3),
    _hat_edge("T2", 6),
    _hat_edge("T2", 4),
    _hat_edge("T1", 7),
    _hat_edge("T1", 9),
    _hat_edge("T2", 6),
    _hat_edge("T2", 8),
    _hat_edge("T1", 11),
    _hat_edge("T1", 1),
)


def _m_edge_length(edge: _MetaEdge) -> float:
    if edge.kind in {"A+", "A-", "B+", "B-"}:
        return 12.0
    return 4.0


def _h_edge_length(edge: _HatEdge) -> float:
    if edge.kind == "T1":
        return _SQRT12
    if edge.kind == "T2":
        return 2.0
    return 4.0


def _polar(distance: float, degrees: float) -> Vec:
    radians = math.radians(degrees)
    return Vec(
        distance * math.cos(radians),
        distance * math.sin(radians),
    )


def _vector_sum(vectors: tuple[Vec, ...]) -> Vec:
    total_x = 0.0
    total_y = 0.0
    for vector in vectors:
        total_x += vector.x
        total_y += vector.y
    return Vec(total_x, total_y)


def _turn_meta_edge(edge: _MetaEdge, amount: int) -> _MetaEdge:
    return _meta_edge(edge.kind, edge.turn + amount)


def _meta_edge_reps(edge: _MetaEdge) -> tuple[_MetaEdge, ...]:
    turn = edge.turn
    if edge.kind == "A-":
        return (
            _meta_edge("B-", turn),
            _meta_edge("X-", turn),
            _meta_edge("X+", turn + 1),
        )
    if edge.kind == "A+":
        return (
            _meta_edge("X-", turn + 1),
            _meta_edge("X+", turn),
            _meta_edge("B+", turn),
        )
    if edge.kind == "B-":
        return (
            _meta_edge("X-", turn + 1),
            _meta_edge("X+", turn),
            _meta_edge("A-", turn),
        )
    if edge.kind == "B+":
        return (
            _meta_edge("A+", turn),
            _meta_edge("X-", turn),
            _meta_edge("X+", turn + 1),
        )
    if edge.kind == "F-":
        return (
            _meta_edge("X+", turn),
            _meta_edge("L", turn),
            _meta_edge("X-", turn),
            _meta_edge("F+", turn + 1),
        )
    if edge.kind == "F+":
        return (
            _meta_edge("F-", turn + 1),
            _meta_edge("X+", turn),
            _meta_edge("L", turn),
            _meta_edge("X-", turn),
        )
    if edge.kind == "L":
        return (_meta_edge("L", turn - 1),)
    if edge.kind == "X-":
        return (
            _meta_edge("X-", turn - 1),
            _meta_edge("X+", turn),
            _meta_edge("L", turn),
            _meta_edge("X-", turn),
            _meta_edge("F+", turn + 1),
        )
    return (
        _meta_edge("F-", turn + 1),
        _meta_edge("X+", turn),
        _meta_edge("L", turn),
        _meta_edge("X-", turn),
        _meta_edge("X+", turn - 1),
    )


def _substitution_children(meta: str) -> tuple[_PlacedMetatile, ...]:
    if meta == _META_H:
        return (
            _PlacedMetatile(
                _META_H,
                0,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("B+", 2),
                    _meta_edge("X-", 1),
                ),
            ),
            _PlacedMetatile(
                _META_H,
                -2,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("B+", 2),
                    _meta_edge("X-", 1),
                ),
            ),
            _PlacedMetatile(
                _META_H,
                0,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("B-", 1),
                    _meta_edge("X-", 1),
                ),
            ),
            _PlacedMetatile(
                _META_T,
                0,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("B+", 2),
                    _meta_edge("X-", 1),
                    _meta_edge("X+", 0),
                ),
            ),
            _PlacedMetatile(
                _META_F,
                -1,
                (_meta_edge("F-", 3), _meta_edge("X+", 2), _meta_edge("L", 2), _meta_edge("X-", 2)),
            ),
            _PlacedMetatile(
                _META_F,
                1,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("B-", 1),
                    _meta_edge("X-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("L", 0),
                    _meta_edge("X-", 0),
                ),
            ),
            _PlacedMetatile(
                _META_F,
                3,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("B+", 2),
                    _meta_edge("X-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("B-", 1),
                    _meta_edge("X-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("L", 2),
                    _meta_edge("X-", 2),
                ),
            ),
            _PlacedMetatile(
                _META_P,
                2,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("B+", 2),
                    _meta_edge("X-", 1),
                ),
            ),
            _PlacedMetatile(
                _META_P,
                1,
                (_meta_edge("F-", 1), _meta_edge("X+", 0), _meta_edge("L", 0), _meta_edge("X-", 0)),
            ),
            _PlacedMetatile(
                _META_P,
                3,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("B-", 1),
                    _meta_edge("X-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("B-", 1),
                    _meta_edge("X-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("L", 2),
                    _meta_edge("X-", 2),
                ),
            ),
        )
    if meta == _META_T:
        return (_PlacedMetatile(_META_H, -1, (_meta_edge("X-", 2),)),)
    if meta == _META_P:
        return (
            _PlacedMetatile(
                _META_P,
                1,
                (_meta_edge("F-", 1), _meta_edge("X+", 0), _meta_edge("L", 0), _meta_edge("X-", 0)),
            ),
            _PlacedMetatile(
                _META_H,
                5,
                (_meta_edge("F-", 1), _meta_edge("X+", 0), _meta_edge("L", 0), _meta_edge("X-", 0)),
            ),
            _PlacedMetatile(
                _META_H,
                4,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 2),
                    _meta_edge("B+", 2),
                    _meta_edge("X-", 1),
                ),
            ),
            _PlacedMetatile(
                _META_F,
                5,
                (_meta_edge("F-", 3), _meta_edge("X+", 2), _meta_edge("L", 2), _meta_edge("X-", 2)),
            ),
            _PlacedMetatile(
                _META_F,
                2,
                (
                    _meta_edge("F-", 1),
                    _meta_edge("X+", 0),
                    _meta_edge("L", 0),
                    _meta_edge("X-", 0),
                    _meta_edge("X+", -1),
                    _meta_edge("B-", 0),
                    _meta_edge("X-", 0),
                    _meta_edge("X+", 1),
                    _meta_edge("L", 1),
                    _meta_edge("X-", 1),
                ),
            ),
        )
    return (
        _PlacedMetatile(
            _META_P,
            1,
            (_meta_edge("F-", 1), _meta_edge("X+", 0), _meta_edge("L", 0), _meta_edge("X-", 0)),
        ),
        _PlacedMetatile(
            _META_H,
            5,
            (_meta_edge("F-", 1), _meta_edge("X+", 0), _meta_edge("L", 0), _meta_edge("X-", 0)),
        ),
        _PlacedMetatile(
            _META_H,
            4,
            (_meta_edge("F-", 1), _meta_edge("X+", 2), _meta_edge("B+", 2), _meta_edge("X-", 1)),
        ),
        _PlacedMetatile(
            _META_F,
            5,
            (_meta_edge("F-", 3), _meta_edge("X+", 2), _meta_edge("L", 2), _meta_edge("X-", 2)),
        ),
        _PlacedMetatile(
            _META_F,
            2,
            (
                _meta_edge("F-", 1),
                _meta_edge("X+", 0),
                _meta_edge("L", 0),
                _meta_edge("X-", 0),
                _meta_edge("X+", -1),
                _meta_edge("B-", 0),
                _meta_edge("X-", 0),
                _meta_edge("X+", 1),
                _meta_edge("L", 1),
                _meta_edge("X-", 1),
            ),
        ),
        _PlacedMetatile(
            _META_F,
            0,
            (
                _meta_edge("F-", 1),
                _meta_edge("X+", 0),
                _meta_edge("L", 0),
                _meta_edge("X-", 0),
                _meta_edge("X+", -1),
                _meta_edge("L", -1),
                _meta_edge("X-", -1),
            ),
        ),
    )


def _substitute(placed: _PlacedMetatile) -> tuple[_PlacedMetatile, ...]:
    expanded_parent_dist = tuple(child for edge in placed.dist for child in _meta_edge_reps(edge))
    children: list[_PlacedMetatile] = []
    for child in _substitution_children(placed.meta):
        children.append(
            _PlacedMetatile(
                meta=child.meta,
                turn=placed.turn + child.turn,
                dist=expanded_parent_dist
                + tuple(_turn_meta_edge(edge, placed.turn) for edge in child.dist),
            )
        )
    return tuple(children)


def _substitute_many(tiles: tuple[_PlacedMetatile, ...]) -> tuple[_PlacedMetatile, ...]:
    return tuple(child for tile in tiles for child in _substitute(tile))


_H8_ROOT_SEED: tuple[_PlacedMetatile, ...] = (
    _PlacedMetatile(
        _META_H,
        -2,
        (
            _meta_edge("F-", 1),
            _meta_edge("X+", 2),
            _meta_edge("B+", 2),
            _meta_edge("X-", 1),
        ),
    ),
    _PlacedMetatile(
        _META_H,
        0,
        (
            _meta_edge("F-", 1),
            _meta_edge("X+", 0),
            _meta_edge("B-", 1),
            _meta_edge("X-", 1),
        ),
    ),
)


def _metatile_to_hats(placed: _PlacedMetatile) -> tuple[_PlacedHat, ...]:
    meta = placed.meta
    turn = placed.turn
    origin = placed.dist
    if meta == _META_H:
        return (
            _PlacedHat(origin, (2 * turn) - 2, False, 1),
            _PlacedHat(
                origin + (_meta_edge("X+", turn), _meta_edge("B-", turn + 1)),
                (2 * turn) + 2,
                False,
                12,
            ),
            _PlacedHat(
                origin + (_meta_edge("X+", turn + 2), _meta_edge("A-", turn + 2)),
                (2 * turn) + 2,
                False,
                7,
            ),
            _PlacedHat(
                origin
                + (
                    _meta_edge("X+", turn + 2),
                    _meta_edge("L", turn + 2),
                    _meta_edge("L", turn + 1),
                ),
                (2 * turn + 4) % 12,
                True,
                6,
            ),
        )
    if meta == _META_T:
        return (_PlacedHat(origin, 2 * turn, False, 11),)
    if meta == _META_P:
        return (
            _PlacedHat(origin, (2 * turn) - 2, False, 1),
            _PlacedHat(origin + (_meta_edge("X-", turn),), 2 * turn, False, 11),
        )
    return (
        _PlacedHat(origin, (2 * turn) - 2, False, 1),
        _PlacedHat(origin + (_meta_edge("X-", turn),), 2 * turn, False, 11),
    )


def _shift_edges(edges: tuple[_HatEdge, ...], shift: int) -> tuple[_HatEdge, ...]:
    normalized = shift % len(edges)
    return edges[normalized:] + edges[:normalized]


def _meta_origin(dist: tuple[_MetaEdge, ...]) -> Vec:
    return _vector_sum(tuple(_polar(_m_edge_length(edge), 60.0 * edge.turn) for edge in dist))


def _hat_vertices(placed: _PlacedHat) -> tuple[Vec, ...]:
    origin = _meta_origin(placed.dist)
    edges = _shift_edges(
        _FLIPPED_HAT_TEMPLATE if placed.flipped else _HAT_TEMPLATE,
        placed.shift,
    )
    points = [origin]
    current = origin
    for edge in edges:
        step = _polar(_h_edge_length(edge), 30.0 * (placed.turn + edge.turn))
        current = Vec(current.x + step.x, current.y + step.y)
        points.append(current)
    return tuple(Vec(point.x * _OUTPUT_SCALE, point.y * _OUTPUT_SCALE) for point in points[:-1])


def meta_place(dist: tuple[_MetaEdge, ...], steps: Mapping[str, Steps]) -> Steps:
    """Return where edges lead: as they are, and after growing once and twice.

    Larger metatiles are not scaled copies of smaller ones, but these three say where the
    edges lead after growing any number of times.
    """
    points: list[float] = []
    for _ in range(3):
        end: Steps = (0, 0)
        for edge in dist:
            end = add(end, turn(steps[edge.kind], edge.turn, 6))
        points += end
        dist = tuple(child for edge in dist for child in _meta_edge_reps(edge))
    return tuple(points)


def meta_seed(depth: int, steps: Mapping[str, Steps]) -> Placed:
    """Return the first large metatile of a board."""
    root = _H8_ROOT_SEED[0]
    dist = root.dist
    for _ in range(depth):
        dist = tuple(child for edge in dist for child in _meta_edge_reps(edge))
    return Placed(root.meta, root.turn % 6, meta_place(dist, steps))


def _corners(
    placed: _PlacedHat, sides: Mapping[str, Steps], steps: Mapping[str, Steps]
) -> tuple[Steps, ...]:
    edges = _shift_edges(
        _FLIPPED_HAT_TEMPLATE if placed.flipped else _HAT_TEMPLATE,
        placed.shift,
    )
    corners = [meta_place(placed.dist, steps)[:2]]
    for edge in edges[:-1]:
        # Sides of type T1 lie halfway between the six directions, the others along them.
        side = turn(sides[edge.kind], (placed.turn + edge.turn) // 2, 6)
        corners.append(add(corners[-1], side))
    return tuple(corners)


def hat_splits(
    name: str,
    kind: str,
    *,
    sides: Mapping[str, Steps],
    steps: Mapping[str, Steps],
    seed: Callable[[int], Placed],
    first_step: complex,
) -> SplitRule:
    """Return how the metatiles of the Hat split, for tiles with sides of any two lengths.

    ``sides`` has the steps of a tile's sides in the first direction, or right after it,
    and ``steps`` those of the metatiles' edges.
    """
    metatiles = (_META_H, _META_T, _META_P, _META_F)
    return SplitRule(
        turns=6,
        # The metatiles' L edges turn by one direction each time, so these turn too.
        growth=((1, -1), (-4, 3), (4, -1)),
        pieces={
            meta: tuple(
                Placed(child.meta, child.turn % 6, meta_place(child.dist, steps))
                for child in _substitution_children(meta)
            )
            for meta in metatiles
        },
        shapes={
            meta: tuple(
                Shape(f"{name}:{meta}{number}", kind, _corners(hat, sides, steps))
                for number, hat in enumerate(_metatile_to_hats(_PlacedMetatile(meta, 0, ())))
            )
            for meta in metatiles
        },
        # The second H in an H, a third of a turn from it.
        loop=(1,),
        seed=lambda depth: (seed(depth), depth),
        frame=lambda _depth: (first_step, False),
    )


_META_STEPS: dict[str, Steps] = {
    **dict.fromkeys(("A+", "A-", "B+", "B-"), (6, 0)),
    **dict.fromkeys(("X+", "X-", "F+", "F-", "L"), (2, 0)),
}
SPLITS = hat_splits(
    "hat",
    HAT_KIND,
    sides={"T1": (1, 1), "T2": (1, 0), "T3": (2, 0)},
    steps=_META_STEPS,
    seed=lambda depth: meta_seed(depth, _META_STEPS),
    first_step=2 * _OUTPUT_SCALE,
)


def _orientation_token(turn: int) -> str:
    return str((30 * turn) % 360)


def _chirality_token(flipped: bool) -> str:
    return "right" if flipped else "left"


def _hat_record(index: int, placed: _PlacedHat) -> PatchRecord:
    vertices = _hat_vertices(placed)
    return {
        "id": f"hat:{index}",
        "kind": HAT_KIND,
        "center": (
            round(polygon_centroid(vertices).x, 6),
            round(polygon_centroid(vertices).y, 6),
        ),
        "vertices": tuple((round(vertex.x, 9), round(vertex.y, 9)) for vertex in vertices),
        "tile_family": HAT_TILE_FAMILY,
        "orientation_token": _orientation_token(placed.turn),
        "chirality_token": _chirality_token(placed.flipped),
    }


def build_hat_patch(patch_depth: int) -> AperiodicPatch:
    resolved_depth = max(0, int(patch_depth))
    metatiles = _H8_ROOT_SEED
    for _ in range(resolved_depth):
        metatiles = _substitute_many(metatiles)

    placed_hats = tuple(
        placed_hat for metatile in metatiles for placed_hat in _metatile_to_hats(metatile)
    )
    records = [_hat_record(index, placed_hat) for index, placed_hat in enumerate(placed_hats)]
    # A hat's long side is two collinear edges, and a neighbour may meet only
    # half of it, so tiles that share part of an edge are neighbours too.
    return patch_from_records(resolved_depth, records, neighbor_mode="segment_overlap")
