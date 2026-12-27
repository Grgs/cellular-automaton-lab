from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import CHAIR_KIND
from backend.simulation.aperiodic_split_loop import Placed, Shape, SplitRule
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    encode_float,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

_UNIT_CHAIR_POLYGONS: dict[int, tuple[Vec, ...]] = {
    0: (
        Vec(0.0, 0.0),
        Vec(0.0, 1.0),
        Vec(0.0, 2.0),
        Vec(1.0, 2.0),
        Vec(1.0, 1.0),
        Vec(2.0, 1.0),
        Vec(2.0, 0.0),
        Vec(1.0, 0.0),
    ),
    1: (
        Vec(0.0, 0.0),
        Vec(0.0, 1.0),
        Vec(1.0, 1.0),
        Vec(1.0, 2.0),
        Vec(2.0, 2.0),
        Vec(2.0, 1.0),
        Vec(2.0, 0.0),
        Vec(1.0, 0.0),
    ),
    2: (
        Vec(2.0, 0.0),
        Vec(1.0, 0.0),
        Vec(1.0, 1.0),
        Vec(0.0, 1.0),
        Vec(0.0, 2.0),
        Vec(1.0, 2.0),
        Vec(2.0, 2.0),
        Vec(2.0, 1.0),
    ),
    3: (
        Vec(1.0, 0.0),
        Vec(0.0, 0.0),
        Vec(0.0, 1.0),
        Vec(0.0, 2.0),
        Vec(1.0, 2.0),
        Vec(2.0, 2.0),
        Vec(2.0, 1.0),
        Vec(1.0, 1.0),
    ),
}

_CHAIR_SUBSTITUTION_RULES: dict[int, tuple[tuple[int, float, float], ...]] = {
    0: (
        (0, 0.0, 0.0),
        (0, 1.0, 1.0),
        (1, 2.0, 0.0),
        (3, 0.0, 2.0),
    ),
    1: (
        (0, 0.0, 0.0),
        (1, 1.0, 1.0),
        (1, 2.0, 0.0),
        (2, 2.0, 2.0),
    ),
    2: (
        (1, 2.0, 0.0),
        (2, 1.0, 1.0),
        (2, 2.0, 2.0),
        (3, 0.0, 2.0),
    ),
    3: (
        (0, 0.0, 0.0),
        (2, 2.0, 2.0),
        (3, 0.0, 2.0),
        (3, 1.0, 1.0),
    ),
}

# Two chairs back to back, as they also lie in larger chairs, so that the tiling goes on
# past them.
_DEFAULT_ROOT_SEEDS: tuple[tuple[str, int, float, float], ...] = (
    ("root0", 3, 3.0, 0.0),
    ("root1", 2, 1.0, 0.0),
)


def _placed(orientation: int, x: float, y: float) -> Placed:
    """Return a chair as the first one, turned about its outer corner."""
    corner_x, corner_y = ((0, 0), (2, 0), (2, 2), (0, 2))[orientation]
    return Placed("chair", orientation, (x + corner_x, y + corner_y))


def _seed(depth: int) -> tuple[Placed, int]:
    _, orientation, x, y = _DEFAULT_ROOT_SEEDS[1]
    placed = _placed(orientation, x, y)
    return placed._replace(place=tuple(step * 2**depth for step in placed.place)), depth


# The third piece of a chair lies a quarter turn from it.
SPLITS = SplitRule(
    turns=4,
    growth=((2, 0),),
    pieces={"chair": tuple(_placed(*child) for child in _CHAIR_SUBSTITUTION_RULES[0])},
    shapes={
        "chair": (
            Shape("chair", CHAIR_KIND, tuple((at.x, at.y) for at in _UNIT_CHAIR_POLYGONS[0])),
        )
    },
    loop=(2,),
    seed=_seed,
    # Boards of every depth are the same size, so their tiles are ever smaller.
    frame=lambda depth: (0.5**depth, False),
)


def _chair_id(
    path: str, orientation: int, scale_factor: float, anchor_x: float, anchor_y: float
) -> str:
    return (
        f"chair:{path}:o{orientation}:s{encode_float(scale_factor)}:"
        f"{encode_float(anchor_x)}:{encode_float(anchor_y)}"
    )


def _scaled_polygon(
    orientation: int,
    scale_factor: float,
    anchor_x: float,
    anchor_y: float,
) -> tuple[Vec, ...]:
    return tuple(
        Vec(
            anchor_x + (scale_factor * vertex.x),
            anchor_y + (scale_factor * vertex.y),
        )
        for vertex in _UNIT_CHAIR_POLYGONS[orientation]
    )


def _chair_record(
    path: str,
    orientation: int,
    scale_factor: float,
    anchor_x: float,
    anchor_y: float,
) -> PatchRecord:
    polygon = _scaled_polygon(orientation, scale_factor, anchor_x, anchor_y)
    return {
        "id": _chair_id(path, orientation, scale_factor, anchor_x, anchor_y),
        "kind": CHAIR_KIND,
        "center": rounded_point(polygon_centroid(polygon)),
        "vertices": tuple(rounded_point(vertex) for vertex in polygon),
        "orientation_token": str(orientation),
    }


def _collect_chair_records(
    remaining_depth: int,
    orientation: int,
    parent_scale: float,
    anchor_x: float,
    anchor_y: float,
    path: str,
    records: list[PatchRecord],
) -> None:
    if remaining_depth <= 0:
        records.append(_chair_record(path, orientation, parent_scale, anchor_x, anchor_y))
        return

    child_scale = parent_scale / 2.0
    for index, (child_orientation, grid_x, grid_y) in enumerate(
        _CHAIR_SUBSTITUTION_RULES[orientation]
    ):
        _collect_chair_records(
            remaining_depth - 1,
            child_orientation,
            child_scale,
            anchor_x + (grid_x * child_scale),
            anchor_y + (grid_y * child_scale),
            f"{path}.child{index}",
            records,
        )


def collect_chair_records(patch_depth: int) -> list[PatchRecord]:
    resolved_depth = max(0, int(patch_depth))
    records: list[PatchRecord] = []
    for path, orientation, anchor_x, anchor_y in _DEFAULT_ROOT_SEEDS:
        _collect_chair_records(
            resolved_depth,
            orientation,
            1.0,
            anchor_x,
            anchor_y,
            path,
            records,
        )
    return records


def _collect_canonical_chair_records(patch_depth: int) -> list[PatchRecord]:
    resolved_depth = max(0, int(patch_depth))
    records: list[PatchRecord] = []
    _collect_chair_records(resolved_depth, 0, 1.0, 0.0, 0.0, "root", records)
    return records


def build_chair_patch(patch_depth: int) -> AperiodicPatch:
    resolved_depth = max(0, int(patch_depth))
    records = collect_chair_records(resolved_depth)
    return patch_from_records(
        resolved_depth,
        records,
        neighbor_mode="segment_overlap",
    )
