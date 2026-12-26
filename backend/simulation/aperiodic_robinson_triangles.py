"""Generator for Robinson's triangles, the rhombs of Penrose P3 cut in half.

A thick rhomb cut along its long middle line gives two thick triangles, with an angle of
108 degrees, and a thin rhomb cut along its short one gives two thin triangles, with an
angle of 36 degrees. Both have two sides as long as a rhomb's. They are their own mirror
images, but the way they split is not, so each comes in a left- and a right-handed form.
Pieces always meet along whole sides.

In the middle of every patch are ten thick triangles that make a star of five rhombs. It
takes turns at every step with the one whose rhombs lie the other way around, which looks
the same but grows differently (see ``aperiodic_penrose_halves``).

Source: https://tilings.math.uni-bielefeld.de/substitution/robinson-triangle/
"""

from __future__ import annotations

from typing import Any

from backend.simulation.aperiodic_family_manifest import (
    ROBINSON_THICK_KIND,
    ROBINSON_THIN_KIND,
    ROBINSON_TILE_FAMILY,
)
from backend.simulation.aperiodic_golden_triangles import (
    DIRECTIONS,
    LEFT,
    ORIGIN,
    RIGHT,
    SIDES,
    Corner,
    add,
    grow,
    position,
    triangle_record,
)
from backend.simulation.aperiodic_penrose_halves import (
    Half,
    HalfRule,
    along,
    direction_of,
)
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    patch_from_records,
)


def cut(half: Half) -> tuple[Half, ...]:
    """Cut a grown triangle, from the corner between its equal sides to the other two."""
    kind, top, second, third = half
    if kind == ROBINSON_THICK_KIND:
        on_base, on_side = along(third, second), along(third, top)
        return (
            Half(ROBINSON_THICK_KIND, on_base, top, second),
            Half(ROBINSON_THICK_KIND, on_side, third, on_base),
            Half(ROBINSON_THIN_KIND, on_base, top, on_side),
        )
    on_side = along(top, third)
    return (
        Half(ROBINSON_THICK_KIND, on_side, top, second),
        Half(ROBINSON_THIN_KIND, second, third, on_side),
    )


def _rhomb(direction: int, *, turned: bool) -> tuple[Half, Half]:
    """Both halves of a thick rhomb that points away from the middle in a direction."""
    # The golden mean times a side.
    far = add(ORIGIN, grow(SIDES[direction]), -1)
    ends = (far, ORIGIN) if turned else (ORIGIN, far)
    return (
        Half(ROBINSON_THICK_KIND, SIDES[(direction + 1) % DIRECTIONS], *ends),
        Half(ROBINSON_THICK_KIND, SIDES[direction - 1], *ends),
    )


RULE = HalfRule(
    cut=cut,
    even=tuple(half for direction in range(0, 10, 2) for half in _rhomb(direction, turned=False)),
    odd=tuple(half for direction in range(1, 10, 2) for half in _rhomb(direction, turned=True)),
)


def _directions(half: Half) -> tuple[int, int]:
    """Where the equal sides lead, first to the second corner and then to the third."""
    return direction_of(half.first, half.second), direction_of(half.first, half.third)


def hand(half: Half) -> str:
    """Left where the second corner comes before the third, going around to the left."""
    second, third = _directions(half)
    return LEFT if (third - second) % DIRECTIONS < DIRECTIONS / 2 else RIGHT


def outline(half: Half) -> tuple[Corner, Corner, Corner]:
    """Return the corners with the triangle to the left of each side."""
    _, top, second, third = half
    return (top, second, third) if hand(half) == LEFT else (top, third, second)


def _id_prefix(half: Half) -> str:
    top, before, _ = outline(half)
    return f"{half.kind}:{direction_of(top, before)}"


def _shape(half: Half) -> dict[str, Any]:
    return {
        "prefix": _id_prefix(half),
        "kind": half.kind,
        "outline": [list(corner) for corner in outline(half)],
    }


def describe_splits() -> dict[str, Any]:
    """Return what decides, at any place, which tile is there."""
    return RULE.describe_splits(_shape)


def _record(half: Half) -> PatchRecord:
    top, before, after = (position(corner) for corner in outline(half))
    return triangle_record(
        cell_id=f"{_id_prefix(half)}:{':'.join(map(str, half.first))}",
        kind=half.kind,
        vertices=((top.real, top.imag), (before.real, before.imag), (after.real, after.imag)),
        tile_family=ROBINSON_TILE_FAMILY,
        orientation_token=str(direction_of(*outline(half)[:2]) * 36),
        chirality_token=hand(half),
    )


def build_robinson_triangles_patch(patch_depth: int) -> AperiodicPatch:
    depth = max(0, int(patch_depth))
    return patch_from_records(depth, [_record(half) for half in RULE.halves(depth)])
