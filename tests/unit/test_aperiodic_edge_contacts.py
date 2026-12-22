"""Every aperiodic neighbour graph must match the tiles' real edge contacts.

The contacts here come straight from the cell polygons, by a brute-force
comparison that shares no code with the generators' neighbour builders: two
cells are edge neighbours exactly when one of their edges lies along one of the
other's for a positive length. That includes a short edge meeting only part of
a longer one, as where a hat's long side (two collinear edges) meets a short
side. Rules such as WireWorld lose signals across any contact a graph misses.
"""

from __future__ import annotations

import math
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.simulation.topology import build_topology
from backend.simulation.topology_catalog import (
    default_patch_depth_for_tiling_family,
    describe_topology_variants,
    is_aperiodic_geometry,
)

_Point = tuple[float, float]

# Modes whose neighbourhoods deliberately reach past edge contacts.
_NON_EDGE_ADJACENCY_MODES = frozenset({"vertex"})


def _edges(vertices: tuple[_Point, ...]) -> list[tuple[_Point, _Point]]:
    return [
        (vertices[index], vertices[(index + 1) % len(vertices)]) for index in range(len(vertices))
    ]


def _shared_length(
    first: tuple[_Point, _Point], second: tuple[_Point, _Point], tolerance: float
) -> float:
    """Length along which two edges coincide, measured on the longer one."""
    if math.dist(*first) < math.dist(*second):
        first, second = second, first
    (ax, ay), (bx, by) = first
    length = math.dist(*first)
    unit_x, unit_y = (bx - ax) / length, (by - ay) / length
    projections = []
    for px, py in second:
        if abs((px - ax) * unit_y - (py - ay) * unit_x) > tolerance:
            return 0.0
        projections.append((px - ax) * unit_x + (py - ay) * unit_y)
    return min(length, max(projections)) - max(0.0, min(projections))


def _pair(first: str, second: str) -> tuple[str, str]:
    return (first, second) if first < second else (second, first)


def _geometric_contacts(polygons: list[tuple[str, tuple[_Point, ...]]]) -> set[tuple[str, str]]:
    shortest = min(
        math.dist(*edge)
        for _, vertices in polygons
        for edge in _edges(vertices)
        if math.dist(*edge) > 0
    )
    tolerance = 1e-4 * shortest
    boxes = []
    for cell_id, vertices in polygons:
        xs = [x for x, _ in vertices]
        ys = [y for _, y in vertices]
        boxes.append((min(xs), max(xs), min(ys), max(ys), cell_id, vertices))
    boxes.sort(key=lambda box: box[0])

    contacts: set[tuple[str, str]] = set()
    for index, (_, right, bottom, top, cell_id, vertices) in enumerate(boxes):
        for other_left, _, other_bottom, other_top, other_id, other_vertices in boxes[index + 1 :]:
            if other_left > right + tolerance:
                break
            if other_bottom > top + tolerance or other_top < bottom - tolerance:
                continue
            if any(
                _shared_length(edge, other_edge, tolerance) > tolerance
                for edge in _edges(vertices)
                for other_edge in _edges(other_vertices)
            ):
                contacts.add(_pair(cell_id, other_id))
    return contacts


class AperiodicEdgeContactTests(unittest.TestCase):
    def test_neighbor_graphs_match_polygon_edge_contacts(self) -> None:
        variants = [
            variant
            for variant in describe_topology_variants()
            if is_aperiodic_geometry(variant["geometry_key"])
        ]
        self.assertTrue(variants)
        for variant in variants:
            geometry = variant["geometry_key"]
            with self.subTest(geometry=geometry):
                depth = default_patch_depth_for_tiling_family(variant["tiling_family"])
                topology = build_topology(geometry, 0, 0, depth)
                polygons = [
                    (cell.id, cell.vertices) for cell in topology.cells if cell.vertices is not None
                ]
                self.assertEqual(len(polygons), len(topology.cells))

                contacts = _geometric_contacts(polygons)
                graph = {
                    _pair(cell.id, neighbor)
                    for cell in topology.cells
                    for neighbor in cell.neighbors
                    if neighbor is not None
                }

                missing = sorted(contacts - graph)
                if missing:
                    self.fail(f"{len(missing)} edge contacts missing, e.g. {missing[:3]}")
                if variant["adjacency_mode"] not in _NON_EDGE_ADJACENCY_MODES:
                    extra = sorted(graph - contacts)
                    if extra:
                        self.fail(f"{len(extra)} neighbours share no edge, e.g. {extra[:3]}")


if __name__ == "__main__":
    unittest.main()
