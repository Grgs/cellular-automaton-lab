from __future__ import annotations

from backend.simulation.aperiodic_prototiles import build_aperiodic_patch
from backend.simulation.aperiodic_support import AperiodicPatch
from backend.simulation.aperiodic_support.geometry import compatibility_extent
from backend.simulation.hyperbolic_tilings import RegularTiling
from backend.simulation.periodic_face_tilings import build_periodic_face_cells
from backend.simulation.topology_family_manifest import HYPERBOLIC_TILINGS
from backend.simulation.topology_types import LatticeCell, LatticeTopology, topology_revision


def topology_from_aperiodic_patch(
    geometry: str,
    patch: AperiodicPatch,
    *,
    topology_revision_value: str | None = None,
) -> LatticeTopology:
    cells = tuple(
        LatticeCell(
            id=cell.id,
            kind=cell.kind,
            neighbors=cell.neighbors,
            center=cell.center,
            vertices=cell.vertices,
            tile_family=cell.tile_family,
            orientation_token=cell.orientation_token,
            chirality_token=cell.chirality_token,
            decoration_tokens=cell.decoration_tokens,
        )
        for cell in patch.cells
    )
    return LatticeTopology(
        geometry=geometry,
        width=patch.width,
        height=patch.height,
        cells=cells,
        topology_revision=(
            topology_revision_value
            if topology_revision_value is not None
            else topology_revision(geometry, patch.width, patch.height, patch.patch_depth)
        ),
        patch_depth=patch.patch_depth,
    )


def build_aperiodic_topology_cells(
    geometry: str,
    patch_depth: int,
) -> tuple[int, int, int, tuple[LatticeCell, ...]]:
    patch = build_aperiodic_patch(geometry, patch_depth)
    topology = topology_from_aperiodic_patch(geometry, patch)
    return topology.width, topology.height, topology.patch_depth or 0, topology.cells


def build_periodic_face_topology_cells(
    geometry: str,
    width: int,
    height: int,
) -> tuple[LatticeCell, ...]:
    return tuple(
        LatticeCell(
            id=cell.id,
            kind=cell.kind,
            neighbors=cell.neighbors,
            slot=cell.slot,
            center=cell.center,
            vertices=cell.vertices,
        )
        for cell in build_periodic_face_cells(geometry, width, height)
    )


_POLYGON_KINDS = {3: "triangle", 4: "square", 5: "pentagon", 7: "heptagon", 8: "octagon"}


def build_hyperbolic_topology_cells(
    geometry: str,
    rings: int,
) -> tuple[int, int, tuple[LatticeCell, ...]]:
    sides, around = HYPERBOLIC_TILINGS[geometry]
    kind = _POLYGON_KINDS[sides]
    tiles = RegularTiling(sides, around).tiles(rings)
    ids = [f"{kind}:{tile.ring}:{tile.number}" for tile in tiles]
    corners = [corner for tile in tiles for corner in tile.corners]
    return (
        compatibility_extent([x for x, _ in corners]),
        compatibility_extent([y for _, y in corners]),
        tuple(
            LatticeCell(
                id=cell_id,
                kind=kind,
                neighbors=tuple(ids[neighbor] for neighbor in tile.neighbors),
                center=tile.center,
                vertices=tile.corners,
                tile_family="hyperbolic",
            )
            for cell_id, tile in zip(ids, tiles, strict=True)
        ),
    )
