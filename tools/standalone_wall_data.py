"""Export comparison-wall boards as data the browser can run without Python.

Python stays the only place a tiling is built: this writes the boards it built
(cells, adjacency, seed orders, and named-seed placements) plus the rule
catalog. ``frontend/standalone/wall-engine.ts`` steps them, and
``tests/unit/test_wall_engine_parity.py`` holds its results to the Python engine.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Final

from backend.rules import RuleRegistry
from backend.simulation.rule_context_frames import topology_frame_for
from backend.simulation.seeding.comparison import board_size_for
from backend.simulation.seeding.shapes import NAMED_PATTERNS, place_pattern
from backend.simulation.seeding.traversal import TRAVERSALS
from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import get_topology_variant_for_geometry
from backend.simulation.topology_preview import build_topology_preview

WALL_DATA_VERSION: Final = 1
# The size and tilings of FEATURED_COMPARE_DEMO in frontend/compare/compare-options.ts.
WALL_GRID_SIZE: Final = 22
WALL_GEOMETRIES: Final = (
    "square",
    "trihexagonal-3-6-3-6",
    "penrose-p3-rhombs",
    "hat-monotile",
)


def build_wall_index() -> dict[str, Any]:
    """Return the catalog the browser reads before it fetches any board."""
    return {
        "version": WALL_DATA_VERSION,
        "grid_size": WALL_GRID_SIZE,
        "geometries": list(WALL_GEOMETRIES),
        "rules": RuleRegistry().describe_rules(),
    }


def build_wall_board(geometry: str, grid_size: int = WALL_GRID_SIZE) -> dict[str, Any]:
    """Return one board, with cells referenced by their index."""
    preview = build_topology_preview({"geometry": geometry, "grid_size": grid_size})
    topology = build_topology(geometry, *board_size_for(geometry, grid_size))
    frame = topology_frame_for(topology)
    variant = get_topology_variant_for_geometry(geometry)
    index_by_id = {cell.id: index for index, cell in enumerate(topology.cells)}
    kinds = sorted({cell["kind"] for cell in preview["cells"]})
    return {
        "version": WALL_DATA_VERSION,
        "geometry": geometry,
        "tiling_family": variant.tiling_family,
        "family": variant.family,
        "label": variant.label,
        "topology_revision": preview["topology_revision"],
        "topology_spec": preview["topology_spec"],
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
            name: [index_by_id[cell_id] for cell_id in traversal(frame)]
            for name, traversal in TRAVERSALS.items()
        },
        "shapes": {
            name: [index_by_id[cell_id] for cell_id in place_pattern(frame, offsets)]
            for name, offsets in NAMED_PATTERNS.items()
        },
    }


def write_wall_data(output_dir: Path) -> None:
    """Write ``index.json`` and one file per board."""
    output_dir.mkdir(parents=True, exist_ok=True)
    files = {"index": build_wall_index()}
    files.update({geometry: build_wall_board(geometry) for geometry in WALL_GEOMETRIES})
    for name, payload in files.items():
        (output_dir / f"{name}.json").write_text(
            json.dumps(payload, separators=(",", ":")), encoding="utf-8"
        )
