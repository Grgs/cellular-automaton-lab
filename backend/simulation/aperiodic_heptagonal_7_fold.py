"""Heptagonal 7-fold rhomb tiling (de Bruijn multigrid).

This module builds the **7-fold rhomb tiling** -- the heptagonal analogue of
the Penrose (5-fold) and Socolar (12-fold) rhomb tilings -- via the de Bruijn
generalized-dual (multigrid) construction, the same method the Penrose
multigrid families use (:mod:`backend.simulation.aperiodic_penrose_multigrid`).

Construction: seven line families spaced ``2*pi/7`` apart (a "heptagrid":
``symmetry=7`` with seven offsets so the families have normals at
``0, 2*pi/7, ..., 12*pi/7``). Seven is odd, so -- unlike an even-symmetry grid
where antiparallel families ``i`` and ``i + N/2`` would be redundant -- all
seven families are distinct and used directly. The de Bruijn dual of that
multigrid is a 7-fold rhomb tiling whose tiles are the three heptagonal rhombi:
the thin rhombus (acute angle ``pi/7 ~ 25.7 deg``), the medium rhombus
(``2*pi/7 ~ 51.4 deg``), and the wide rhombus (``3*pi/7 ~ 77.1 deg``). Generic
offsets keep the multigrid regular (only two lines cross at any point), so
every cell is a 4-vertex rhombus and the patch is edge-to-edge, gap-free, and
overlap-free. As with the Penrose multigrid families this is a bounding-box
crop: ``patch_depth`` scales the half-extent of the crop rather than applying a
substitution inflation.

This is the de Bruijn heptagrid rhombus tiling. It is *not* the
Goodman-Strauss 7-fold tiling, which is a different (marked-prototile,
substitution) construction; see ``docs/TILING_KNOWN_DEVIATIONS.md``.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    HEPTAGONAL_7_FOLD_MEDIUM_KIND,
    HEPTAGONAL_7_FOLD_THIN_KIND,
    HEPTAGONAL_7_FOLD_TILE_FAMILY,
    HEPTAGONAL_7_FOLD_WIDE_KIND,
)
from backend.simulation.aperiodic_rhomb_multigrid import RhombClass, RhombMultigridTiling
from backend.simulation.aperiodic_support import AperiodicPatch

_TILING = RhombMultigridTiling(
    tile_family=HEPTAGONAL_7_FOLD_TILE_FAMILY,
    # A heptagrid: ``symmetry=7`` makes each family-normal step 2*pi/7, and seven
    # offsets select the seven families at 0, 2*pi/7, ..., 12*pi/7. Because 7 is
    # odd there are no antiparallel partners to drop, so all seven families are
    # used directly.
    symmetry=7,
    # Seven generic, distinct offsets keep the multigrid regular: no three lines
    # are concurrent, so every dual cell is a 4-vertex rhombus (no singular star
    # vertices). Their sum is non-integer, which also avoids a singular vertex at
    # the origin. The exact values are arbitrary within those constraints; they
    # only fix which finite crop of the (aperiodic) tiling is shown.
    offsets=(0.05, 0.13, 0.24, 0.38, 0.51, 0.63, 0.79),
    # Depth-0 half-extent and per-depth growth of the crop. Growth is tuned to a
    # usable cell-count pace.
    base_half_extent=1.0,
    depth_growth=1.5,
    angle_step_degrees=180.0 / 7.0,
    rhombs=(
        RhombClass(HEPTAGONAL_7_FOLD_THIN_KIND, "h7thin"),
        RhombClass(HEPTAGONAL_7_FOLD_MEDIUM_KIND, "h7med"),
        RhombClass(HEPTAGONAL_7_FOLD_WIDE_KIND, "h7wide"),
    ),
    direction_buckets=14,
)


def build_heptagonal_7_fold_patch(patch_depth: int) -> AperiodicPatch:
    """Build the 7-fold heptagonal rhomb tiling patch."""
    return _TILING.build_patch(patch_depth)
