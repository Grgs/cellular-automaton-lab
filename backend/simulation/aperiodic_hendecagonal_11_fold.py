"""Hendecagonal 11-fold rhomb tiling (de Bruijn multigrid).

This module builds the **11-fold rhomb tiling** -- the hendecagonal analogue of
the Penrose (5-fold), heptagonal (7-fold), enneagonal (9-fold), and Socolar
(12-fold) rhomb tilings -- via the de Bruijn generalized-dual (multigrid)
construction, the same method the Penrose multigrid families use
(:mod:`backend.simulation.aperiodic_penrose_multigrid`).

Construction: eleven line families spaced ``2*pi/11`` apart (a "hendecagrid":
``symmetry=11`` with eleven offsets so the families have normals at
``0, 2*pi/11, ..., 20*pi/11``). Eleven is prime, so -- unlike an even-symmetry
grid where antiparallel families ``i`` and ``i + N/2`` would be redundant, and
unlike 9-fold where families 0/3/6 share a 120-degree sub-symmetry -- all
eleven families are fully independent and used directly. The de Bruijn dual of
that multigrid is an 11-fold rhomb tiling whose tiles are the five hendecagonal
rhombi with acute angles ``k * 180/11`` degrees for ``k = 1..5`` (~16.4, ~32.7,
~49.1, ~65.5, ~81.8 degrees). Generic offsets keep the multigrid regular (only
two lines cross at any point), so every cell is a 4-vertex rhombus and the patch
is edge-to-edge, gap-free, and overlap-free. As with the Penrose multigrid
families this is a bounding-box crop: ``patch_depth`` scales the half-extent of
the crop rather than applying a substitution inflation.

This is the de Bruijn hendecagrid rhombus tiling. It is *not* a marked-prototile
substitution tiling; see ``docs/TILING_KNOWN_DEVIATIONS.md``.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    HENDECAGONAL_11_FOLD_RHOMB_1_KIND,
    HENDECAGONAL_11_FOLD_RHOMB_2_KIND,
    HENDECAGONAL_11_FOLD_RHOMB_3_KIND,
    HENDECAGONAL_11_FOLD_RHOMB_4_KIND,
    HENDECAGONAL_11_FOLD_RHOMB_5_KIND,
    HENDECAGONAL_11_FOLD_TILE_FAMILY,
)
from backend.simulation.aperiodic_rhomb_multigrid import RhombClass, RhombMultigridTiling
from backend.simulation.aperiodic_support import AperiodicPatch

_TILING = RhombMultigridTiling(
    tile_family=HENDECAGONAL_11_FOLD_TILE_FAMILY,
    # A hendecagrid: ``symmetry=11`` makes each family-normal step 2*pi/11, and
    # eleven offsets select the eleven families. Because 11 is prime there are no
    # antiparallel partners to drop and no sub-symmetry concurrences, so all eleven
    # families are used directly.
    symmetry=11,
    # Eleven generic, distinct offsets keep the multigrid regular: no three lines
    # are concurrent, so every dual cell is a 4-vertex rhombus (no singular star
    # vertices). Their sum is non-integer, which also avoids a singular vertex at
    # the origin. The exact values are arbitrary within those constraints; they only
    # fix which finite crop of the (aperiodic) tiling is shown.
    offsets=(0.04, 0.12, 0.19, 0.27, 0.36, 0.44, 0.53, 0.61, 0.68, 0.77, 0.86),
    # Depth-0 half-extent and per-depth growth of the crop. Growth is tuned to a
    # usable cell-count pace: ~57/127/268/634 cells at depths 0..3.
    base_half_extent=0.6,
    depth_growth=1.5,
    angle_step_degrees=180.0 / 11.0,
    rhombs=(
        RhombClass(HENDECAGONAL_11_FOLD_RHOMB_1_KIND, "h11r1"),
        RhombClass(HENDECAGONAL_11_FOLD_RHOMB_2_KIND, "h11r2"),
        RhombClass(HENDECAGONAL_11_FOLD_RHOMB_3_KIND, "h11r3"),
        RhombClass(HENDECAGONAL_11_FOLD_RHOMB_4_KIND, "h11r4"),
        RhombClass(HENDECAGONAL_11_FOLD_RHOMB_5_KIND, "h11r5"),
    ),
    direction_buckets=11,
)


def build_hendecagonal_11_fold_patch(patch_depth: int) -> AperiodicPatch:
    """Build the 11-fold hendecagonal rhomb tiling patch."""
    return _TILING.build_patch(patch_depth)
