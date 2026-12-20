"""Socolar 12-fold dodecagonal rhomb tiling (de Bruijn multigrid).

The Socolar tiling (Socolar, *Simple octagonal and dodecagonal quasicrystals*,
Phys. Rev. B 39, 1989) is a 12-fold quasiperiodic tiling. Its exact marked
substitution rule is published only as a rule diagram, so this module does not
reproduce that substitution. Instead it builds the **dodecagonal rhomb tiling**
-- the rhombus variant of the Socolar tiling, which is mutually locally
derivable from the already-shipped ``shield`` tiling -- via the de Bruijn
generalized-dual (multigrid) construction, the same method the Penrose
multigrid families use (:mod:`backend.simulation.aperiodic_penrose_multigrid`).

Construction: six line families spaced 30 degrees apart (a "dodecagrid":
``symmetry=12`` with six offsets so the families have normals at
``0, 30, ..., 150`` degrees). The de Bruijn dual of that multigrid is a
12-fold rhomb tiling whose tiles are the three dodecagonal rhombi -- the
30-degree (thin) rhombus, the 60-degree (wide) rhombus, and the 90-degree
square. Generic offsets keep the multigrid regular (only two lines cross at any
point), so every cell is a 4-vertex rhombus and the patch is edge-to-edge,
gap-free, and overlap-free. As with the Penrose multigrid families this is a
bounding-box crop: ``patch_depth`` scales the half-extent of the crop rather
than applying a substitution inflation.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    SOCOLAR_12_FOLD_RHOMB_30_KIND,
    SOCOLAR_12_FOLD_RHOMB_60_KIND,
    SOCOLAR_12_FOLD_SQUARE_KIND,
    SOCOLAR_12_FOLD_TILE_FAMILY,
)
from backend.simulation.aperiodic_rhomb_multigrid import RhombClass, RhombMultigridTiling
from backend.simulation.aperiodic_support import AperiodicPatch

_TILING = RhombMultigridTiling(
    tile_family=SOCOLAR_12_FOLD_TILE_FAMILY,
    # A dodecagrid: ``symmetry=12`` makes each family-normal step 30 degrees, and
    # six offsets select the six families at 0, 30, ..., 150 degrees (their
    # antiparallel partners would be redundant parallel lines).
    symmetry=12,
    # Six generic, distinct offsets keep the multigrid regular: no three lines are
    # concurrent, so every dual cell is a 4-vertex rhombus (no singular star
    # vertices). The exact values are arbitrary within that constraint; they only
    # fix which finite crop of the (aperiodic) tiling is shown.
    offsets=(0.05, 0.12, 0.27, 0.41, 0.58, 0.69),
    # Depth-0 half-extent and per-depth growth of the crop. Growth is below the
    # dodecagonal inflation factor (2 + sqrt(3) ~ 3.732) so the cell count rises at
    # a usable pace: ~44 / 108 / 270 / 620 / 1450 cells at depths 0..4.
    base_half_extent=1.0,
    depth_growth=1.55,
    angle_step_degrees=30.0,
    rhombs=(
        RhombClass(SOCOLAR_12_FOLD_RHOMB_30_KIND, "sr30"),
        RhombClass(SOCOLAR_12_FOLD_RHOMB_60_KIND, "sr60"),
        RhombClass(SOCOLAR_12_FOLD_SQUARE_KIND, "ssq"),
    ),
    direction_buckets=6,
    direction_label_step=30,
    # Six families leave every sector wide enough for the builder's usual nudge.
    nudge_epsilon=1e-3,
)


def build_socolar_12_fold_patch(patch_depth: int) -> AperiodicPatch:
    """Build the Socolar dodecagonal rhomb tiling patch."""
    return _TILING.build_patch(patch_depth)
