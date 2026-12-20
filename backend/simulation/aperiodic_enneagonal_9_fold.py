"""Enneagonal 9-fold rhomb tiling (de Bruijn multigrid).

This module builds the **9-fold rhomb tiling** -- the enneagonal analogue of
the Penrose (5-fold), heptagonal (7-fold), and Socolar (12-fold) rhomb tilings
-- via the de Bruijn generalized-dual (multigrid) construction, the same method
the Penrose multigrid families use
(:mod:`backend.simulation.aperiodic_penrose_multigrid`).

Construction: nine line families spaced ``2*pi/9`` (20 degrees) apart (an
"enneagrid": ``symmetry=9`` with nine offsets so the families have normals at
``0, 20, ..., 160`` degrees). Nine is odd, so -- unlike an even-symmetry grid
where antiparallel families ``i`` and ``i + N/2`` would be redundant -- all
nine families are distinct and used directly. The de Bruijn dual of that
multigrid is a 9-fold rhomb tiling whose tiles are the four enneagonal rhombi
with acute angles ``20``, ``40``, ``60``, and ``80`` degrees (``k * 180/9`` for
``k = 1..4``). Generic offsets keep the multigrid regular (only two lines cross
at any point), so every cell is a 4-vertex rhombus and the patch is
edge-to-edge, gap-free, and overlap-free. As with the Penrose multigrid
families this is a bounding-box crop: ``patch_depth`` scales the half-extent of
the crop rather than applying a substitution inflation.

This is the de Bruijn enneagrid rhombus tiling. It is *not* a Danzer-style
9-fold substitution tiling, which is a different (marked-prototile,
substitution) construction; see ``docs/TILING_KNOWN_DEVIATIONS.md``.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    ENNEAGONAL_9_FOLD_RHOMB_20_KIND,
    ENNEAGONAL_9_FOLD_RHOMB_40_KIND,
    ENNEAGONAL_9_FOLD_RHOMB_60_KIND,
    ENNEAGONAL_9_FOLD_RHOMB_80_KIND,
    ENNEAGONAL_9_FOLD_TILE_FAMILY,
)
from backend.simulation.aperiodic_rhomb_multigrid import RhombClass, RhombMultigridTiling
from backend.simulation.aperiodic_support import AperiodicPatch

_TILING = RhombMultigridTiling(
    tile_family=ENNEAGONAL_9_FOLD_TILE_FAMILY,
    # An enneagrid: ``symmetry=9`` makes each family-normal step 2*pi/9 (20 deg),
    # and nine offsets select the nine families at 0, 20, ..., 160 degrees. Because
    # 9 is odd there are no antiparallel partners to drop, so all nine families are
    # used directly.
    symmetry=9,
    # Nine generic, distinct offsets keep the multigrid regular: no three lines are
    # concurrent, so every dual cell is a 4-vertex rhombus (no singular star
    # vertices). This matters especially for 9-fold, where families 0/3/6 sit at
    # mutual 120-degree angles and would be prone to triple-line coincidences under
    # special offsets; generic offsets avoid them. Their sum is non-integer, which
    # also avoids a singular vertex at the origin. The exact values are arbitrary
    # within those constraints; they only fix which finite crop is shown.
    offsets=(0.04, 0.13, 0.21, 0.35, 0.42, 0.56, 0.67, 0.78, 0.89),
    # Depth-0 half-extent and per-depth growth of the crop. Growth is tuned to a
    # usable cell-count pace: ~62/137/292/641 cells at depths 0..3.
    base_half_extent=0.75,
    depth_growth=1.5,
    angle_step_degrees=180.0 / 9.0,
    rhombs=(
        RhombClass(ENNEAGONAL_9_FOLD_RHOMB_20_KIND, "e9r20"),
        RhombClass(ENNEAGONAL_9_FOLD_RHOMB_40_KIND, "e9r40"),
        RhombClass(ENNEAGONAL_9_FOLD_RHOMB_60_KIND, "e9r60"),
        RhombClass(ENNEAGONAL_9_FOLD_RHOMB_80_KIND, "e9r80"),
    ),
    direction_buckets=9,
    direction_label_step=20,
)


def build_enneagonal_9_fold_patch(patch_depth: int) -> AperiodicPatch:
    """Build the 9-fold enneagonal rhomb tiling patch."""
    return _TILING.build_patch(patch_depth)
