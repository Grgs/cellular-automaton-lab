"""Tridecagonal 13-fold rhomb tiling (de Bruijn multigrid).

This module builds the **13-fold rhomb tiling** -- the tridecagonal analogue of
the Penrose (5-fold), heptagonal (7-fold), enneagonal (9-fold), hendecagonal
(11-fold), and Socolar (12-fold) rhomb tilings -- via the de Bruijn
generalized-dual (multigrid) construction, the same method the Penrose multigrid
families use (:mod:`backend.simulation.aperiodic_penrose_multigrid`).

Construction: thirteen line families spaced ``2*pi/13`` apart (a "tridecagrid":
``symmetry=13`` with thirteen offsets). Thirteen is prime, so -- unlike an
even-symmetry grid where antiparallel families ``i`` and ``i + N/2`` would be
redundant, and unlike 9-fold where families 0/3/6 share a 120-degree
sub-symmetry -- all thirteen families are fully independent and used directly.
The de Bruijn dual of that multigrid is a 13-fold rhomb tiling whose tiles are
the six tridecagonal rhombi with acute angles ``k * 180/13`` degrees for
``k = 1..6`` (~13.8, ~27.7, ~41.5, ~55.4, ~69.2, ~83.1 degrees). Generic offsets
keep the multigrid regular (only two lines cross at any point), so every cell is
a 4-vertex rhombus and the patch is edge-to-edge, gap-free, and overlap-free. As
with the Penrose multigrid families this is a bounding-box crop: ``patch_depth``
scales the half-extent of the crop rather than applying a substitution inflation.

This is the de Bruijn tridecagrid rhombus tiling. It is *not* a marked-prototile
substitution tiling; see ``docs/TILING_KNOWN_DEVIATIONS.md``.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    TRIDECAGONAL_13_FOLD_RHOMB_1_KIND,
    TRIDECAGONAL_13_FOLD_RHOMB_2_KIND,
    TRIDECAGONAL_13_FOLD_RHOMB_3_KIND,
    TRIDECAGONAL_13_FOLD_RHOMB_4_KIND,
    TRIDECAGONAL_13_FOLD_RHOMB_5_KIND,
    TRIDECAGONAL_13_FOLD_RHOMB_6_KIND,
    TRIDECAGONAL_13_FOLD_TILE_FAMILY,
)
from backend.simulation.aperiodic_rhomb_multigrid import RhombClass, RhombMultigridTiling
from backend.simulation.aperiodic_support import AperiodicPatch

_TILING = RhombMultigridTiling(
    tile_family=TRIDECAGONAL_13_FOLD_TILE_FAMILY,
    # A tridecagrid: ``symmetry=13`` makes each family-normal step 2*pi/13, and
    # thirteen offsets select the thirteen families. Because 13 is prime there are
    # no antiparallel partners to drop and no sub-symmetry concurrences, so all
    # thirteen families are used directly.
    symmetry=13,
    # Thirteen generic, distinct offsets keep the multigrid regular: no three lines
    # are concurrent, so every dual cell is a 4-vertex rhombus (no singular star
    # vertices). Their sum is non-integer, which also avoids a singular vertex at
    # the origin. The exact values are arbitrary within those constraints; they only
    # fix which finite crop of the (aperiodic) tiling is shown.
    offsets=(0.03, 0.11, 0.18, 0.26, 0.34, 0.41, 0.49, 0.57, 0.64, 0.72, 0.79, 0.87, 0.94),
    # Depth-0 half-extent and per-depth growth of the crop. Growth is tuned to a
    # usable cell-count pace: ~72/150/317/707 cells at depths 0..3. (A smaller
    # depth-0 crop can leave a corner rhombus attached only at a vertex -- an
    # isolated cell in the edge-adjacency graph -- so 0.55 is the smallest base that
    # keeps the depth-0 patch connected.)
    base_half_extent=0.55,
    depth_growth=1.5,
    angle_step_degrees=180.0 / 13.0,
    rhombs=(
        RhombClass(TRIDECAGONAL_13_FOLD_RHOMB_1_KIND, "t13r1"),
        RhombClass(TRIDECAGONAL_13_FOLD_RHOMB_2_KIND, "t13r2"),
        RhombClass(TRIDECAGONAL_13_FOLD_RHOMB_3_KIND, "t13r3"),
        RhombClass(TRIDECAGONAL_13_FOLD_RHOMB_4_KIND, "t13r4"),
        RhombClass(TRIDECAGONAL_13_FOLD_RHOMB_5_KIND, "t13r5"),
        RhombClass(TRIDECAGONAL_13_FOLD_RHOMB_6_KIND, "t13r6"),
    ),
    direction_buckets=13,
)


def build_tridecagonal_13_fold_patch(patch_depth: int) -> AperiodicPatch:
    """Build the 13-fold tridecagonal rhomb tiling patch."""
    return _TILING.build_patch(patch_depth)
