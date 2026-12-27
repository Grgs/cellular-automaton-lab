"""Export comparison-wall tilings as data the browser can run without Python.

Python stays the only place a tiling is defined and verified. A patch tiling has
one board at every grid size, so its file holds that board; each other depth the
old editor offered has a file of its own, so links made there still open. A
repeating tiling has a different board at each size, so its file holds the
repeating unit, which ``frontend/standalone/wall-boards.ts`` lays out. ``wall-engine.ts`` then steps
either kind, and ``tests/unit/test_wall_engine_parity.py`` holds both modules to
the Python engine.
"""

from __future__ import annotations

import json
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any, Final

from backend.rules import RuleRegistry
from backend.simulation import (
    aperiodic_ammann_a2,
    aperiodic_ammann_a3,
    aperiodic_ammann_a4,
    aperiodic_ammann_beenker,
    aperiodic_binary_rhombs,
    aperiodic_chair,
    aperiodic_conch,
    aperiodic_danzer_7_fold,
    aperiodic_dodecagonal_square_triangle,
    aperiodic_enneagonal_9_fold,
    aperiodic_equithirds,
    aperiodic_girih,
    aperiodic_goodman_strauss_7_fold,
    aperiodic_harriss_9_fold,
    aperiodic_hat,
    aperiodic_hendecagonal_11_fold,
    aperiodic_heptagonal_7_fold,
    aperiodic_l_tetromino,
    aperiodic_p_pentomino,
    aperiodic_penrose_p1,
    aperiodic_penrose_p2,
    aperiodic_pinwheel,
    aperiodic_pinwheel_2_1,
    aperiodic_robinson_triangles,
    aperiodic_shield,
    aperiodic_socolar_12_fold,
    aperiodic_socolar_hexagonal,
    aperiodic_spectre,
    aperiodic_sphinx,
    aperiodic_taylor_socolar,
    aperiodic_tridecagonal_13_fold,
    aperiodic_tuebingen_triangle,
    aperiodic_turtle,
)
from backend.simulation.aperiodic_exact_similarity import SimilaritySplits
from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A2_GEOMETRY,
    AMMANN_A3_GEOMETRY,
    AMMANN_A4_GEOMETRY,
    AMMANN_BEENKER_GEOMETRY,
    BINARY_RHOMBS_GEOMETRY,
    CHAIR_GEOMETRY,
    CONCH_GEOMETRY,
    DANZER_7_FOLD_GEOMETRY,
    DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY,
    ENNEAGONAL_9_FOLD_GEOMETRY,
    EQUITHIRDS_GEOMETRY,
    GIRIH_GEOMETRY,
    GOODMAN_STRAUSS_7_FOLD_GEOMETRY,
    HARRISS_9_FOLD_GEOMETRY,
    HAT_MONOTILE_GEOMETRY,
    HENDECAGONAL_11_FOLD_GEOMETRY,
    HEPTAGONAL_7_FOLD_GEOMETRY,
    L_TETROMINO_GEOMETRY,
    P_PENTOMINO_GEOMETRY,
    PENROSE_GEOMETRY,
    PENROSE_P1_GEOMETRY,
    PENROSE_P2_GEOMETRY,
    PENROSE_VERTEX_GEOMETRY,
    PINWHEEL_2_1_GEOMETRY,
    PINWHEEL_GEOMETRY,
    ROBINSON_TRIANGLES_GEOMETRY,
    SHIELD_GEOMETRY,
    SOCOLAR_12_FOLD_GEOMETRY,
    SOCOLAR_HEXAGONAL_GEOMETRY,
    SPECTRE_GEOMETRY,
    SPHINX_COMPACT_PAIR_GEOMETRY,
    SPHINX_GEOMETRY,
    SPHINX_WIDE_PAIR_GEOMETRY,
    TAYLOR_SOCOLAR_GEOMETRY,
    THICK_RHOMB_KIND,
    THIN_RHOMB_KIND,
    TRIDECAGONAL_13_FOLD_GEOMETRY,
    TUEBINGEN_TRIANGLE_GEOMETRY,
    TURTLE_MONOTILE_GEOMETRY,
)
from backend.simulation.aperiodic_rhomb_multigrid import RhombMultigridTiling
from backend.simulation.aperiodic_split_loop import SplitRule
from backend.simulation.penrose import PENROSE_P3_OFFSETS
from backend.simulation.periodic_face_pattern_data import load_periodic_face_pattern_payloads
from backend.simulation.rule_context_geometry import regular_geometry
from backend.simulation.seeding.comparison import MAX_BOARD_CELLS, board_size_for
from backend.simulation.seeding.patches import comparison_patch_depth, seeding_frame_for
from backend.simulation.seeding.shapes import NAMED_PATTERNS, place_pattern
from backend.simulation.seeding.traversal import TRAVERSALS
from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import (
    SUPPORTED_GEOMETRIES,
    geometry_uses_patch_depth,
    get_topology_variant_for_geometry,
    is_hyperbolic_geometry,
    maximum_patch_depth_for_tiling_family,
    minimum_patch_depth_for_tiling_family,
)
from backend.simulation.topology_family_manifest import TRIANGLE_GEOMETRY
from backend.simulation.topology_preview import build_topology_preview
from backend.simulation.topology_types import topology_revision

WALL_DATA_VERSION: Final = 6
# The grid sizes a comparison accepts; mirrors frontend/compare/compare-limits.ts.
MIN_GRID_SIZE: Final = 2
MAX_GRID_SIZE: Final = 64


def _line_grids(tiling: RhombMultigridTiling) -> dict[str, Any]:
    return {
        "symmetry": tiling.symmetry,
        "offsets": list(tiling.offsets),
        # From the narrowest: how a tile's id starts, and its kind.
        "tiles": [[rhomb.id_prefix, rhomb.kind] for rhomb in tiling.rhombs],
    }


_PENROSE_LINE_GRIDS: Final[dict[str, Any]] = {
    # The normals in penrose.py turn the other way.
    "symmetry": -len(PENROSE_P3_OFFSETS),
    "offsets": list(PENROSE_P3_OFFSETS),
    "tiles": [["rn", THIN_RHOMB_KIND], ["rt", THICK_RHOMB_KIND]],
    "ids_count_lines": True,
}
# Never-repeating tilings whose tiles the browser can compute at any place, and what
# ``frontend/standalone/wall-grids.ts`` computes them from.
LINE_GRID_TILINGS: Final[dict[str, dict[str, Any]]] = {
    HEPTAGONAL_7_FOLD_GEOMETRY: _line_grids(aperiodic_heptagonal_7_fold.TILING),
    ENNEAGONAL_9_FOLD_GEOMETRY: _line_grids(aperiodic_enneagonal_9_fold.TILING),
    HENDECAGONAL_11_FOLD_GEOMETRY: _line_grids(aperiodic_hendecagonal_11_fold.TILING),
    SOCOLAR_12_FOLD_GEOMETRY: _line_grids(aperiodic_socolar_12_fold.TILING),
    TRIDECAGONAL_13_FOLD_GEOMETRY: _line_grids(aperiodic_tridecagonal_13_fold.TILING),
    PENROSE_GEOMETRY: _PENROSE_LINE_GRIDS,
    PENROSE_VERTEX_GEOMETRY: {**_PENROSE_LINE_GRIDS, "corners": True},
}
# The same for tilings whose tiles are where a test of their place says so, with what
# ``frontend/standalone/wall-windows.ts`` tests.
WINDOW_TILINGS: Final[dict[str, list[dict[str, Any]]]] = {
    SOCOLAR_HEXAGONAL_GEOMETRY: aperiodic_socolar_hexagonal.describe_tile_classes(),
}
# The same for tilings whose large tiles split into smaller ones, with what
# ``frontend/standalone/wall-splits.ts`` splits.
SPLIT_TILINGS: Final[dict[str, dict[str, Any]]] = {
    AMMANN_BEENKER_GEOMETRY: aperiodic_ammann_beenker.describe_splits(),
    GOODMAN_STRAUSS_7_FOLD_GEOMETRY: aperiodic_goodman_strauss_7_fold.RULE.describe_splits(),
    HARRISS_9_FOLD_GEOMETRY: aperiodic_harriss_9_fold.RULE.describe_splits(),
    BINARY_RHOMBS_GEOMETRY: aperiodic_binary_rhombs.RULE.describe_splits(),
    AMMANN_A2_GEOMETRY: aperiodic_ammann_a2.describe_splits(),
    AMMANN_A4_GEOMETRY: aperiodic_ammann_a4.describe_splits(),
    EQUITHIRDS_GEOMETRY: aperiodic_equithirds.describe_splits(),
    CONCH_GEOMETRY: aperiodic_conch.describe_splits(),
    TUEBINGEN_TRIANGLE_GEOMETRY: aperiodic_tuebingen_triangle.describe_splits(),
    TAYLOR_SOCOLAR_GEOMETRY: aperiodic_taylor_socolar.describe_splits(),
    DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY: (aperiodic_dodecagonal_square_triangle.describe_splits()),
    PENROSE_P2_GEOMETRY: aperiodic_penrose_p2.describe_splits(),
    ROBINSON_TRIANGLES_GEOMETRY: aperiodic_robinson_triangles.describe_splits(),
    PENROSE_P1_GEOMETRY: aperiodic_penrose_p1.describe_splits(),
    DANZER_7_FOLD_GEOMETRY: aperiodic_danzer_7_fold.describe_splits(),
    AMMANN_A3_GEOMETRY: aperiodic_ammann_a3.describe_splits(),
}
# What else those need whose boards of different depths lie in different places.
SPLIT_STARTS: Final[dict[str, Callable[[int], dict[str, Any]]]] = {
    PENROSE_P1_GEOMETRY: aperiodic_penrose_p1.describe_start,
    DANZER_7_FOLD_GEOMETRY: aperiodic_danzer_7_fold.describe_start,
    AMMANN_A3_GEOMETRY: aperiodic_ammann_a3.describe_start,
}
# The same for those that a loop of steps through their rule leads all over.
SPLIT_LOOPS: Final[dict[str, SplitRule | SimilaritySplits]] = {
    GIRIH_GEOMETRY: aperiodic_girih.SPLITS,
    SHIELD_GEOMETRY: aperiodic_shield.SPLITS,
    L_TETROMINO_GEOMETRY: aperiodic_l_tetromino.SPLITS,
    CHAIR_GEOMETRY: aperiodic_chair.SPLITS,
    P_PENTOMINO_GEOMETRY: aperiodic_p_pentomino.SPLITS,
    SPHINX_GEOMETRY: aperiodic_sphinx.SPLITS,
    SPHINX_COMPACT_PAIR_GEOMETRY: aperiodic_sphinx.SPLITS_COMPACT_PAIR,
    SPHINX_WIDE_PAIR_GEOMETRY: aperiodic_sphinx.SPLITS_WIDE_PAIR,
    HAT_MONOTILE_GEOMETRY: aperiodic_hat.SPLITS,
    TURTLE_MONOTILE_GEOMETRY: aperiodic_turtle.SPLITS,
    SPECTRE_GEOMETRY: aperiodic_spectre.SPLITS,
    PINWHEEL_GEOMETRY: aperiodic_pinwheel.SPLITS,
    PINWHEEL_2_1_GEOMETRY: aperiodic_pinwheel_2_1.SPLITS,
}
# Large enough that every neighbor offset occurs away from the board's edge.
_SAMPLE_DIMENSION: Final = 6


def build_wall_index(geometries: Sequence[str] = SUPPORTED_GEOMETRIES) -> dict[str, Any]:
    """Return the catalog the browser reads before it fetches any tiling."""
    return {
        "version": WALL_DATA_VERSION,
        "grid_sizes": [MIN_GRID_SIZE, MAX_GRID_SIZE],
        "geometries": list(geometries),
        "cells": {geometry: _cell_count(geometry) for geometry in geometries},
        "rules": RuleRegistry().describe_rules(),
    }


def _cell_count(geometry: str) -> dict[str, Any]:
    """Return what the browser needs to count a board's cells before it builds one."""
    if geometry_uses_patch_depth(geometry):
        return {"usual": comparison_patch_depth(geometry), "depths": patch_cell_counts(geometry)}
    lattice = _lattice_for(geometry)
    faces = [(0, 0)] if lattice.checkerboard else [f.extra for f in lattice.faces]
    return {
        "dimensions": [
            board_size_for(geometry, size)[0] for size in (MIN_GRID_SIZE, MAX_GRID_SIZE)
        ],
        # The factors of width x height, width, height and 1.
        "factors": [
            len(faces),
            sum(rows for _, rows in faces),
            sum(columns for columns, _ in faces),
            sum(columns * rows for columns, rows in faces),
        ],
    }


def _tiling_header(geometry: str) -> dict[str, Any]:
    variant = get_topology_variant_for_geometry(geometry)
    smallest, _, patch_depth = board_size_for(geometry, MIN_GRID_SIZE)
    largest, _, _ = board_size_for(geometry, MAX_GRID_SIZE)
    preview = build_topology_preview(
        {
            "geometry": geometry,
            "width": smallest,
            "height": smallest,
            "patch_depth": patch_depth,
        }
    )
    return {
        "version": WALL_DATA_VERSION,
        "geometry": geometry,
        "tiling_family": variant.tiling_family,
        "family": variant.family,
        "label": variant.label,
        # Width and height are the smallest board's; the browser sets its own.
        "topology_spec": preview["topology_spec"],
        "dimensions": [smallest, largest],
    }


@cache
def patch_cell_counts(geometry: str) -> dict[int, int]:
    """Count the cells at each exported depth.

    Those are the depths the old editor offered whose board a comparison accepts,
    and the depth a comparison uses, which may be deeper.
    """
    family = get_topology_variant_for_geometry(geometry).tiling_family
    smallest, _, _ = board_size_for(geometry, MIN_GRID_SIZE)
    offered = range(
        minimum_patch_depth_for_tiling_family(family),
        maximum_patch_depth_for_tiling_family(family) + 1,
    )
    counts: dict[int, int] = {}
    for depth in sorted({*offered, comparison_patch_depth(geometry)}):
        # Boards only grow with depth.
        cell_count = build_topology(geometry, smallest, smallest, depth).cell_count
        if cell_count > MAX_BOARD_CELLS:
            break
        counts[depth] = cell_count
    return counts


def patch_depths(geometry: str) -> tuple[int, ...]:
    """Return the depths a patch tiling is exported at, shallowest first."""
    return tuple(patch_cell_counts(geometry))


def patch_file_name(geometry: str, depth: int) -> str:
    """Name the file of one patch depth; mirrors ``tilingFileFor`` in wall-engine.ts."""
    return geometry if depth == comparison_patch_depth(geometry) else f"{geometry}.depth-{depth}"


def _build_patch(geometry: str, depth: int) -> dict[str, Any]:
    """Return the board of a patch tiling at one depth, with cells referenced by index."""
    width, height, _ = board_size_for(geometry, MAX_GRID_SIZE)
    preview = build_topology_preview(
        {"geometry": geometry, "width": width, "height": height, "patch_depth": depth}
    )
    frame = seeding_frame_for(build_topology(geometry, width, height, depth))
    kinds = sorted({cell["kind"] for cell in preview["cells"]})
    header = _tiling_header(geometry)
    grids = LINE_GRID_TILINGS.get(geometry)
    windows = WINDOW_TILINGS.get(geometry)
    splits = SPLIT_TILINGS.get(geometry)
    if splits and geometry in SPLIT_STARTS:
        splits = {**splits, **SPLIT_STARTS[geometry](depth)}
    if loop := SPLIT_LOOPS.get(geometry):
        splits = {**loop.describe_splits(), **loop.describe_start(depth)}
    return {
        **header,
        **({"grids": grids} if grids else {}),
        **({"windows": windows} if windows else {}),
        **({"splits": splits} if splits else {}),
        "topology_spec": {**header["topology_spec"], "patch_depth": depth},
        "patch_depths": list(patch_depths(geometry)),
        "topology_revision": preview["topology_revision"],
        "kinds": kinds,
        # One row per cell: id, kind index, then center and vertices as x, y pairs.
        "cells": [
            [
                cell["id"],
                kinds.index(cell["kind"]),
                cell["center"]["x"],
                cell["center"]["y"],
                *(axis for vertex in cell["vertices"] for axis in (vertex["x"], vertex["y"])),
            ]
            for cell in preview["cells"]
        ],
        "neighbors": [list(frame.neighbor_indexes_for(index)) for index in range(frame.cell_count)],
        "orders": {
            name: [frame.index_for(cell_id) for cell_id in traversal(frame)]
            for name, traversal in TRAVERSALS.items()
        },
        "shapes": {
            name: [
                frame.index_for(cell_id)
                for cell_id in place_pattern(
                    frame, offsets, on_disk=is_hyperbolic_geometry(geometry)
                )
            ]
            for name, offsets in NAMED_PATTERNS.items()
        },
    }


@dataclass(frozen=True)
class _Face:
    """One cell of the repeating unit."""

    id_pattern: str
    kind: str
    # None where Python derives the center from the placed vertices.
    center: tuple[float, float] | None
    vertices: tuple[tuple[float, float], ...]
    extra_columns: int = 0
    extra_rows: int = 0

    @property
    def extra(self) -> tuple[int, int]:
        return self.extra_columns, self.extra_rows


@dataclass(frozen=True)
class _Lattice:
    faces: tuple[_Face, ...]
    unit: tuple[float, float]
    odd_row_shift: float = 0.0
    row_skew: float | None = None
    # Two faces that alternate by (x + y) % 2 instead of both filling every unit.
    checkerboard: bool = False

    def places(self, dimension: int) -> Iterator[tuple[int, int, int]]:
        """Yield (face, x, y) in the cell order of a square board."""
        if self.checkerboard:
            for y in range(dimension):
                for x in range(dimension):
                    yield (x + y) % 2, x, y
            return
        for index, face in enumerate(self.faces):
            for y in range(dimension + face.extra_rows):
                for x in range(dimension + face.extra_columns):
                    yield index, x, y


def _regular_lattice(geometry: str) -> _Lattice:
    """Express a regular grid as a repeating unit."""
    id_pattern = "c:{x}:{y}"
    kind, center, vertices = regular_geometry(geometry, 0, 0)
    if geometry == TRIANGLE_GEOMETRY:
        half_side = 0.5
        next_kind, _, next_vertices = regular_geometry(geometry, 1, 0)
        next_row_vertices = regular_geometry(geometry, 0, 1)[2]
        return _Lattice(
            faces=(
                _Face(id_pattern, kind, None, vertices or ()),
                _Face(
                    id_pattern,
                    next_kind,
                    None,
                    tuple((x - half_side, y) for x, y in next_vertices or ()),
                ),
            ),
            unit=(half_side, min(y for _, y in next_row_vertices or ())),
            checkerboard=True,
        )
    right = regular_geometry(geometry, 1, 0)[1]
    below = regular_geometry(geometry, 0, 1)[1]
    return _Lattice(
        faces=(_Face(id_pattern, kind, center, vertices or ()),),
        unit=(right[0] - center[0], below[1] - center[1]),
        odd_row_shift=below[0] - center[0],
    )


def _periodic_lattice(payload: dict[str, Any]) -> _Lattice:
    id_pattern = payload.get("id_pattern", "{prefix}:{slot}:{x}:{y}")
    return _Lattice(
        faces=tuple(
            _Face(
                id_pattern=id_pattern.format(
                    prefix=face["prefix"], slot=face["slot"], x="{x}", y="{y}"
                ),
                kind=face["kind"],
                center=(face["center"]["x"], face["center"]["y"]),
                vertices=tuple((vertex["x"], vertex["y"]) for vertex in face["vertices"]),
                extra_columns=face.get("repeat_x_extra", 0),
                extra_rows=face.get("repeat_y_extra", 0),
            )
            for face in payload["faces"]
        ),
        unit=(payload["unit_width"], payload["unit_height"]),
        odd_row_shift=payload.get("row_offset_x", 0.0),
        row_skew=payload.get("lattice_skew_x"),
    )


# Per face and row parity: the (face, dx, dy) steps to its neighbors.
_NeighborSteps = list[tuple[list[tuple[int, int, int]], list[tuple[int, int, int]]]]


def _neighbor_indexes(geometry: str, dimension: int) -> list[set[int]]:
    topology = build_topology(geometry, dimension, dimension)
    return [
        {neighbor for neighbor in topology.neighbor_indexes_for(index) if neighbor >= 0}
        for index in range(topology.cell_count)
    ]


def _neighbor_steps(geometry: str, lattice: _Lattice, smallest: int) -> _NeighborSteps:
    """Read each face's neighbor steps off a Python-built board."""
    dimension = max(_SAMPLE_DIMENSION, smallest)
    places = list(lattice.places(dimension))
    steps: list[tuple[set[tuple[int, int, int]], set[tuple[int, int, int]]]] = [
        (set(), set()) for _ in lattice.faces
    ]
    for (face, x, y), neighbors in zip(places, _neighbor_indexes(geometry, dimension), strict=True):
        for neighbor in neighbors:
            other_face, other_x, other_y = places[neighbor]
            steps[face][y % 2].add((other_face, other_x - x, other_y - y))

    # The steps must also rebuild a board they were not read from.
    places = list(lattice.places(dimension + 1))
    index_by_place = {place: index for index, place in enumerate(places)}
    for (face, x, y), expected in zip(
        places, _neighbor_indexes(geometry, dimension + 1), strict=True
    ):
        found = {
            index_by_place.get((other_face, x + dx, y + dy))
            for other_face, dx, dy in steps[face][y % 2]
        }
        if found - {None} != expected:
            raise ValueError(f"{geometry}: adjacency at {(face, x, y)} does not repeat.")
    return [(sorted(even), sorted(odd)) for even, odd in steps]


def _lattice_for(geometry: str) -> _Lattice:
    payload = load_periodic_face_pattern_payloads().get(geometry)
    return _regular_lattice(geometry) if payload is None else _periodic_lattice(payload)


def _build_lattice(geometry: str) -> dict[str, Any]:
    """Return the repeating unit of a periodic tiling."""
    lattice = _lattice_for(geometry)
    header = _tiling_header(geometry)
    smallest, largest = header["dimensions"]
    steps = _neighbor_steps(geometry, lattice, smallest)
    return {
        **header,
        # One per board size, from the smallest.
        "topology_revisions": [
            topology_revision(geometry, dimension, dimension)
            for dimension in range(smallest, largest + 1)
        ],
        "unit": list(lattice.unit),
        "odd_row_shift": lattice.odd_row_shift,
        "row_skew": lattice.row_skew,
        "checkerboard": lattice.checkerboard,
        "faces": [
            {
                "id": face.id_pattern,
                "kind": face.kind,
                "center": face.center,
                "vertices": face.vertices,
                "extra": list(face.extra),
                "neighbors": steps[index],
            }
            for index, face in enumerate(lattice.faces)
        ],
        "patterns": NAMED_PATTERNS,
    }


def build_wall_tiling(geometry: str, patch_depth: int | None = None) -> dict[str, Any]:
    """Return everything the browser needs to run one tiling at any grid size.

    A patch tiling's board is at the depth a comparison uses unless one is named.
    """
    if geometry_uses_patch_depth(geometry):
        return _build_patch(
            geometry, comparison_patch_depth(geometry) if patch_depth is None else patch_depth
        )
    return _build_lattice(geometry)


def write_wall_data(output_dir: Path, geometries: Sequence[str] = SUPPORTED_GEOMETRIES) -> None:
    """Write ``index.json``, one file per tiling, and one per other patch depth."""
    output_dir.mkdir(parents=True, exist_ok=True)
    files = {"index": build_wall_index(geometries)}
    for geometry in geometries:
        if not geometry_uses_patch_depth(geometry):
            files[geometry] = build_wall_tiling(geometry)
            continue
        for depth in patch_depths(geometry):
            files[patch_file_name(geometry, depth)] = build_wall_tiling(geometry, depth)
    for name, payload in files.items():
        (output_dir / f"{name}.json").write_text(
            json.dumps(payload, separators=(",", ":")), encoding="utf-8"
        )
