"""Generator for Penrose's kites and darts (P2).

Large kites and darts are not made of whole smaller ones: darts lie halfway across a
large kite's long sides. Halves are, so the splitting works with those (see
``aperiodic_penrose_halves``), and every tile of which it finds a half is then a tile of
the patch, whole. So a patch goes a little past the large tiles that it comes from.

In the middle of every patch are five kites, the "sun". Patches of odd depth grow from
five darts, the "star", which turn into a sun and back at every step.

Source: https://tilings.math.uni-bielefeld.de/substitution/penrose-kite-dart/
"""

from __future__ import annotations

from typing import Any

from backend.simulation.aperiodic_family_manifest import DART_KIND, KITE_KIND
from backend.simulation.aperiodic_golden_triangles import (
    DIRECTIONS,
    ORIGIN,
    SIDES,
    Corner,
    add,
    position,
)
from backend.simulation.aperiodic_penrose_halves import (
    Half,
    HalfRule,
    along,
    direction_of,
    shrink,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)


def cut(half: Half) -> tuple[Half, ...]:
    """Cut a grown half: of a kite, from its sharp to its blunt end and then the side corner,
    or of a dart, from its tip to the inward corner and then the wing."""
    kind, end, middle, side = half
    if kind == KITE_KIND:
        on_middle, on_side = along(end, middle), along(side, end)
        return (
            Half(KITE_KIND, side, on_middle, middle),
            Half(KITE_KIND, side, on_middle, on_side),
            Half(DART_KIND, end, on_side, on_middle),
        )
    on_side = along(end, side)
    return (Half(KITE_KIND, end, middle, on_side), Half(DART_KIND, side, on_side, middle))


def _around(kind: str, direction: int) -> tuple[Half, Half]:
    """Both halves of a tile whose end is in the middle, given where the tile points."""
    axis = SIDES[direction]
    middle = axis if kind == KITE_KIND else shrink(axis)
    return (
        Half(kind, ORIGIN, middle, SIDES[(direction + 1) % DIRECTIONS]),
        Half(kind, ORIGIN, middle, SIDES[direction - 1]),
    )


RULE = HalfRule(
    cut=cut,
    even=tuple(half for direction in range(0, 10, 2) for half in _around(KITE_KIND, direction)),
    odd=tuple(half for direction in range(1, 10, 2) for half in _around(DART_KIND, direction)),
)


def outline(half: Half) -> tuple[Corner, Corner, Corner, Corner]:
    """Return the exact corners of the whole tile, starting from its end."""
    _, end, middle, _ = half
    direction = direction_of(end, middle)
    return (
        end,
        add(end, SIDES[direction - 1]),
        middle,
        add(end, SIDES[(direction + 1) % DIRECTIONS]),
    )


def _id_prefix(half: Half) -> str:
    return f"{half.kind}:{direction_of(half.first, half.second)}"


def _shape(half: Half) -> dict[str, Any] | None:
    corners = outline(half)
    if half.third != corners[-1]:
        # The other half stands for the tile.
        return None
    return {
        "prefix": _id_prefix(half),
        "kind": half.kind,
        "outline": [list(corner) for corner in corners],
    }


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there."""
    return RULE.describe_splits(_shape)


def _record(half: Half) -> PatchRecord:
    points = [position(corner) for corner in outline(half)]
    vertices = tuple(rounded_point((point.real, point.imag)) for point in points)
    return {
        "id": f"{_id_prefix(half)}:{':'.join(map(str, half.first))}",
        "kind": half.kind,
        "center": rounded_point(polygon_centroid(tuple(Vec(x, y) for x, y in vertices))),
        "vertices": vertices,
    }


def build_penrose_p2_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    whole = {(half.kind, half.first, half.second): half for half in RULE.halves(depth)}
    return patch_from_records(depth, [_record(half) for half in whole.values()])
