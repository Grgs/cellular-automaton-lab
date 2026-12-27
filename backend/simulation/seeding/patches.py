"""How much of each patch tiling a comparison shows, and where its seed lands.

A repeating tiling can be laid out at any size, but a patch tiling comes in a few
fixed depths. The wall wants one that can fill a window around the seed, so these
are deeper than the Lab's starting depths. They stay within each family's normal
maximum, so that any wall board can also be opened in the Lab.
"""

from __future__ import annotations

from typing import Final

from backend.simulation.rule_context_frames import TopologyFrame, topology_frame_for
from backend.simulation.topology_catalog import (
    default_patch_depth_for_tiling_family,
    get_topology_variant_for_geometry,
    is_hyperbolic_geometry,
)
from backend.simulation.topology_types import LatticeTopology

# Substitution patches multiply with depth, so a request may not ask for more
# than this unless a comparison uses a deeper patch itself.
_LARGEST_REQUESTED_PATCH_DEPTH: Final = 12

# Patch tilings not listed here are compared at their default depth.
COMPARISON_PATCH_DEPTHS: Final[dict[str, int]] = {
    "ammann-beenker": 3,
    "chair": 5,
    # Each depth adds one ring of neighbors, not a round of substitution.
    "dodecagonal-square-triangle": 24,
    "enneagonal-9-fold": 4,
    "hendecagonal-11-fold": 4,
    "heptagonal-7-fold": 4,
    "l-tetromino": 5,
    "p-pentomino": 5,
    "penrose-p2-kite-dart": 6,
    "penrose-p3-rhombs": 6,
    "penrose-p3-rhombs-vertex": 6,
    "pinwheel": 4,
    "pinwheel-2-1": 4,
    "robinson-triangles": 5,
    "shield": 5,
    "socolar-12-fold": 4,
    "socolar-hexagonal": 8,
    "sphinx": 5,
    "sphinx-compact-pair": 5,
    "sphinx-wide-pair": 5,
    "taylor-socolar": 5,
    "tridecagonal-13-fold": 4,
    "tuebingen-triangle": 5,
    "turtle-monotile": 3,
}

# The average of these patches' cells falls in a thin neck or a notch, where a
# seed would run off the tiling within a few generations. They use this cell of
# the comparison patch instead, picked for having the most tiling around it.
# Sphinx no longer has such a neck, but there its cell keeps earlier runs in place.
SEED_CENTER_CELLS: Final[dict[str, str]] = {
    "hat-monotile": "hat:526",
    "spectre": ("spectre:orientation-120:n500000:n866025:p56971143:p866025:n500000:n62461524"),
    "sphinx": (
        "sphinx:chirality-left:orientation-240:n500000:p866025:p16500000:n866025:n500000:p12990381"
    ),
    "turtle-monotile": "turtle:520",
}


def largest_patch_depth(geometry: str) -> int:
    """The deepest patch a request may name."""
    return max(_LARGEST_REQUESTED_PATCH_DEPTH, comparison_patch_depth(geometry))


def comparison_patch_depth(geometry: str) -> int:
    """Return the patch depth a comparison uses for a patch tiling."""
    family = get_topology_variant_for_geometry(geometry).tiling_family
    return COMPARISON_PATCH_DEPTHS.get(geometry, default_patch_depth_for_tiling_family(family))


def seeding_frame_for(topology: LatticeTopology) -> TopologyFrame:
    """Return the board's frame, centered where a comparison places its seed."""
    if is_hyperbolic_geometry(topology.geometry):
        return topology_frame_for(topology, center_cell=topology.cells[0].id)
    center_cell = SEED_CENTER_CELLS.get(topology.geometry)
    if center_cell is None or topology.patch_depth != comparison_patch_depth(topology.geometry):
        return topology_frame_for(topology)
    return topology_frame_for(topology, center_cell=center_cell)
