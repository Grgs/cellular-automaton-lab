"""Build a single topology and return its cells enriched with geometry.

The wall export (``tools/standalone_wall_data.py``) writes each tiling's board
from it: every cell comes with a polygon (``vertices``) so the browser draws all
families the same way, regular grids included.

Validation failures raise ``PublicApiError`` with a message fit to show.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from backend.contract_validation import parse_bounded_int
from backend.defaults import MAX_GRID_SIZE
from backend.public_errors import PublicApiError
from backend.simulation.rule_context_geometry import cell_geometry
from backend.simulation.seeding.comparison import MAX_BOARD_CELLS, board_size_for
from backend.simulation.seeding.patches import largest_patch_depth, seeding_frame_for
from backend.simulation.seeding.shapes import NAMED_PATTERNS, place_pattern
from backend.simulation.seeding.traversal import TRAVERSALS, bfs_ring_order
from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import (
    SUPPORTED_GEOMETRIES,
    is_hyperbolic_geometry,
    topology_spec_payload,
)

# A thumbnail of a very large patch is neither useful nor cheap to ship, so the
# preview refuses oversized topologies. The frontend also gates on cell_count.
# The cap covers the default sweep size of most tilings (so their begin/end
# preview is offered); only a few extra-dense aperiodic/Archimedean tilings whose
# default patch runs into the tens of thousands of cells stay above it, where the
# ~5 MiB payload and DOM cost would not earn a useful 132 px thumbnail.
_MAX_PREVIEW_CELLS = MAX_BOARD_CELLS
_MIN_DIMENSION = 2
_MAX_DIMENSION = 64


def build_topology_preview(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Validate ``payload`` and return the board's cells and adjacency."""
    geometry = payload.get("geometry")
    if not isinstance(geometry, str) or geometry not in SUPPORTED_GEOMETRIES:
        raise PublicApiError("'geometry' must be a supported geometry key.")

    grid_size_value = payload.get("grid_size")
    if grid_size_value not in (None, ""):
        # Match the size a comparison sweep would use for this geometry, so a
        # live seed preview lands cells exactly where the run will.
        grid_size = parse_bounded_int(
            grid_size_value, default=16, low=_MIN_DIMENSION, high=_MAX_DIMENSION, name="grid_size"
        )
        width, height, patch_depth = board_size_for(geometry, grid_size)
    else:
        width = parse_bounded_int(
            payload.get("width"), default=16, low=_MIN_DIMENSION, high=MAX_GRID_SIZE, name="width"
        )
        height = parse_bounded_int(
            payload.get("height"),
            default=16,
            low=_MIN_DIMENSION,
            high=MAX_GRID_SIZE,
            name="height",
        )
        patch_depth_value = payload.get("patch_depth")
        patch_depth = (
            None
            if patch_depth_value in (None, "")
            else parse_bounded_int(
                patch_depth_value,
                default=0,
                low=0,
                high=largest_patch_depth(geometry),
                name="patch_depth",
            )
        )

    topology = build_topology(geometry, width, height, patch_depth)
    if topology.cell_count > _MAX_PREVIEW_CELLS:
        raise PublicApiError(
            f"Topology has {topology.cell_count} cells; preview limit is {_MAX_PREVIEW_CELLS}."
        )

    frame = seeding_frame_for(topology)
    cells: list[dict[str, Any]] = []
    for cell in topology.cells:
        kind, center, vertices = cell_geometry(topology, cell)
        cells.append(
            {
                "id": cell.id,
                "kind": kind,
                "center": {"x": center[0], "y": center[1]},
                "vertices": [{"x": vertex[0], "y": vertex[1]} for vertex in (vertices or ())],
            }
        )

    result: dict[str, Any] = {
        "topology_revision": topology.topology_revision,
        "topology_spec": dict(
            topology_spec_payload(
                geometry,
                width=width,
                height=height,
                patch_depth=patch_depth,
            )
        ),
        "cells": cells,
        # Where a comparison's seed lands, so the wall can look at the action.
        "center": dict(zip("xy", frame.cell_for(bfs_ring_order(frame)[0]).center, strict=True)),
        # Per cell, the sorted indexes of its neighbors, so the wall can step a board
        # the visitor painted without asking the host again.
        "neighbors": [sorted(frame.neighbor_indexes_for(index)) for index in range(len(cells))],
    }

    if is_hyperbolic_geometry(geometry):
        # Its tiles shrink toward a rim, so views show all of it and not a window.
        result["disk"] = True

    # When a traversal is requested, also return the canonical cell-id order so a
    # caller can place a seed bit-string onto this tiling client-side (the same
    # mapping the comparison uses), e.g. for a live seed preview.
    traversal = payload.get("traversal")
    if traversal is not None:
        if not isinstance(traversal, str) or traversal not in TRAVERSALS:
            raise PublicApiError(f"'traversal' must be one of: {', '.join(sorted(TRAVERSALS))}.")
        result["order"] = list(TRAVERSALS[traversal](frame))

    # When a named shape is requested, return the exact cells the comparison would
    # light (Policy A geometric placement), so a live preview matches the run.
    pattern = payload.get("pattern")
    if pattern not in (None, ""):
        if not isinstance(pattern, str) or pattern not in NAMED_PATTERNS:
            raise PublicApiError(f"'pattern' must be one of: {', '.join(sorted(NAMED_PATTERNS))}.")
        result["shape_cells"] = place_pattern(
            frame, NAMED_PATTERNS[pattern], on_disk=is_hyperbolic_geometry(geometry)
        )

    return result
