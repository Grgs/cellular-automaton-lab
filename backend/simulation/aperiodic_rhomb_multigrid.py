"""Shared N-fold rhomb tilings built from a de Bruijn multigrid.

The 7-, 9-, 11-, 12-, and 13-fold families differ only in their grid symmetry,
offsets, crop size, and rhombus classes. Each family module declares those
values as a ``RhombMultigridTiling``; this module owns the construction.

With generic offsets only two grid lines cross at any point, so every dual cell
is a unit rhombus whose acute interior angle is a whole multiple of the
family's angle step. That angle alone identifies the cell's kind.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from backend.simulation.aperiodic_penrose_multigrid import build_multigrid_cells
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    encode_float,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

Vertices = tuple[tuple[float, float], ...]

# The tightest classes (13-fold) sit ~13.8 degrees apart, so this absorbs float
# drift in the measured angle without ambiguity.
_ANGLE_TOLERANCE_DEGREES = 4.0

# The multigrid builder samples each intersection's sectors by stepping a small
# perpendicular nudge off every ray. A third line can pass very close to an
# intersection, and the larger the patch, the closer one does; a nudge that steps
# over it yields a gap and an overlap. The builder's usual 1e-3 does so within a
# few thousand cells, and 1e-5 within 16,000. This value is still well above
# float-cancellation noise.
_NUDGE_EPSILON = 1e-7


@dataclass(frozen=True)
class RhombClass:
    """One rhombus prototile: its cell kind and the prefix used in cell ids."""

    kind: str
    id_prefix: str


@dataclass(frozen=True)
class RhombMultigridTiling:
    """Parameters of one N-fold rhomb tiling.

    ``rhombs[k - 1]`` is the rhombus whose acute angle is ``k * angle_step``.

    Orientation tokens snap each edge direction (modulo 180 degrees) to one of
    ``direction_buckets`` equal buckets, then report the bucket index times
    ``direction_label_step``. Families with whole-degree steps use the label
    step to publish degrees; the others publish bucket indices.
    """

    tile_family: str
    symmetry: int
    offsets: tuple[float, ...]
    base_half_extent: float
    depth_growth: float
    angle_step_degrees: float
    rhombs: tuple[RhombClass, ...]
    direction_buckets: int
    direction_label_step: int = 1

    def half_extent(self, patch_depth: int) -> float:
        return self.base_half_extent * (self.depth_growth ** max(0, int(patch_depth)))

    def classify(self, vertices: Vertices) -> RhombClass | None:
        """Return the rhombus class, or ``None`` for a degenerate sliver."""
        if len(vertices) != 4:
            return None
        smallest = min(_interior_angles_degrees(vertices))
        index = round(smallest / self.angle_step_degrees)
        if not 1 <= index <= len(self.rhombs):
            return None
        if abs(smallest - index * self.angle_step_degrees) > _ANGLE_TOLERANCE_DEGREES:
            return None
        return self.rhombs[index - 1]

    def orientation_token(self, vertices: Vertices) -> str:
        bucket_degrees = 180.0 / self.direction_buckets
        buckets: set[int] = set()
        for index, start in enumerate(vertices):
            end = vertices[(index + 1) % len(vertices)]
            angle = math.degrees(math.atan2(end[1] - start[1], end[0] - start[0])) % 180.0
            buckets.add(int(round(angle / bucket_degrees)) % self.direction_buckets)
        return "-".join(str(bucket * self.direction_label_step) for bucket in sorted(buckets))

    def build_patch(self, patch_depth: int) -> AperiodicPatch:
        depth = max(0, int(patch_depth))
        records: list[PatchRecord] = []
        for cell in build_multigrid_cells(
            self.half_extent(depth),
            symmetry=self.symmetry,
            offsets=self.offsets,
            nudge_epsilon=_NUDGE_EPSILON,
        ):
            rhomb = self.classify(cell.vertices)
            if rhomb is None:
                # A regular multigrid yields rhombi only; drop float-drift
                # slivers rather than emit an unrecognized cell.
                continue
            vertices = tuple(rounded_point(vertex) for vertex in cell.vertices)
            centroid = polygon_centroid(Vec(x, y) for x, y in vertices)
            records.append(
                {
                    "id": (
                        f"{rhomb.id_prefix}:{encode_float(centroid.x)}:{encode_float(centroid.y)}"
                    ),
                    "kind": rhomb.kind,
                    "center": rounded_point(centroid),
                    "vertices": vertices,
                    "tile_family": self.tile_family,
                    "orientation_token": self.orientation_token(vertices),
                }
            )
        return patch_from_records(depth, records)


def _interior_angles_degrees(vertices: Vertices) -> list[float]:
    count = len(vertices)
    angles: list[float] = []
    for index, current in enumerate(vertices):
        previous = vertices[(index - 1) % count]
        following = vertices[(index + 1) % count]
        ax, ay = previous[0] - current[0], previous[1] - current[1]
        bx, by = following[0] - current[0], following[1] - current[1]
        magnitude = math.hypot(ax, ay) * math.hypot(bx, by)
        if magnitude == 0.0:
            angles.append(0.0)
            continue
        cosine = (ax * bx + ay * by) / magnitude
        angles.append(math.degrees(math.acos(max(-1.0, min(1.0, cosine)))))
    return angles
