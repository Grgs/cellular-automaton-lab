"""Generator for Harriss's 9-fold rhomb tiling.

The rhombs have sharp angles of 20, 40, 60, and 80 degrees. Growing by
``2 + 2*cos(180/9)``, about 3.88, replaces each by whole rhombs, as in the published
rule. See ``backend/simulation/aperiodic_rhomb_substitution.py`` for how rules of
this sort work.

The seed is four rhombs around one corner. The group occurs in the tiling and is
there again after every step, so each patch continues the one before. Of the groups
that do this, it grows into one of the roundest patches.

Source: https://tilings.math.uni-bielefeld.de/substitution/harrisss-9-fold-rhomb/
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    HARRISS_9_FOLD_MEDIUM_KIND,
    HARRISS_9_FOLD_NARROW_KIND,
    HARRISS_9_FOLD_THIN_KIND,
    HARRISS_9_FOLD_TILE_FAMILY,
    HARRISS_9_FOLD_WIDE_KIND,
)
from backend.simulation.aperiodic_rhomb_substitution import Rhomb, RhombSubstitution
from backend.simulation.aperiodic_support import AperiodicPatch

RULE = RhombSubstitution(
    n=9,
    next_power=(-1, 0, 0, 1, 0, 0),
    growth=(0, 0, 1, -1),
    kinds={
        1: HARRISS_9_FOLD_THIN_KIND,
        3: HARRISS_9_FOLD_MEDIUM_KIND,
        5: HARRISS_9_FOLD_WIDE_KIND,
        7: HARRISS_9_FOLD_NARROW_KIND,
    },
    tile_family=HARRISS_9_FOLD_TILE_FAMILY,
    children={
        1: (
            Rhomb(1, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(1, (1, 1, 0, 0, 0, 0), 0),
            Rhomb(1, (1, 2, 1, 0, 0, 0), 10),
            Rhomb(1, (2, 1, 1, 0, 0, -1), 8),
            Rhomb(1, (2, 2, 2, 0, 0, -1), 0),
            Rhomb(3, (2, 2, 2, 0, 0, -1), 8),
            Rhomb(7, (2, 2, 0, 0, 0, 0), 2),
            Rhomb(7, (2, 2, 0, 0, 0, 0), 10),
            Rhomb(7, (2, 3, 1, 0, 0, 0), 10),
            Rhomb(7, (3, 2, 1, 0, 0, -1), 2),
        ),
        3: (
            Rhomb(1, (1, 1, 1, 1, 0, 0), 10),
            Rhomb(3, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(3, (0, 0, 1, 1, 1, 0), 0),
            Rhomb(3, (1, 1, 1, 0, 0, -1), 0),
            Rhomb(3, (1, 1, 1, 1, 1, 0), 10),
            Rhomb(3, (1, 1, 2, 1, 0, -1), 8),
            Rhomb(3, (1, 1, 2, 1, 1, -1), 0),
            Rhomb(5, (1, 0, 1, 1, 0, 0), 4),
            Rhomb(5, (1, 1, 0, 1, 0, 0), 12),
            Rhomb(5, (1, 1, 1, 2, 1, 0), 12),
            Rhomb(5, (1, 1, 2, 1, 1, -1), 8),
            Rhomb(5, (2, 1, 2, 1, 0, -1), 4),
            Rhomb(7, (1, 0, 0, 1, 0, 0), 2),
            Rhomb(7, (1, 0, 0, 1, 0, 0), 12),
            Rhomb(7, (1, 0, 1, 2, 1, 0), 12),
            Rhomb(7, (2, 1, 1, 1, 0, -1), 2),
        ),
        5: (
            Rhomb(3, (0, 1, 0, 1, 1, 2), 14),
            Rhomb(3, (1, 0, 0, 0, 1, 1), 6),
            Rhomb(3, (1, 1, 0, 0, 0, 1), 14),
            Rhomb(3, (1, 1, 0, 0, 1, 1), 10),
            Rhomb(3, (2, 1, 1, 0, 1, 0), 6),
            Rhomb(5, (-1, 0, 0, 1, 1, 1), 0),
            Rhomb(5, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(5, (0, 0, 0, 1, 1, 2), 14),
            Rhomb(5, (0, 1, 0, 1, 1, 1), 10),
            Rhomb(5, (0, 1, 1, 1, 1, 0), 0),
            Rhomb(5, (1, 0, 0, 0, 0, 1), 4),
            Rhomb(5, (1, 0, 0, 0, 0, 1), 14),
            Rhomb(5, (1, 1, 1, 0, 0, -1), 0),
            Rhomb(5, (1, 1, 1, 0, 1, 0), 8),
            Rhomb(5, (2, 1, 1, 0, 0, 0), 4),
            Rhomb(7, (0, 1, 1, 1, 1, 0), 8),
        ),
        7: (
            Rhomb(1, (0, -1, -1, 1, 2, 1), 16),
            Rhomb(1, (0, -1, 0, 1, 1, 0), 8),
            Rhomb(1, (1, 0, 0, 0, 1, 0), 16),
            Rhomb(1, (1, 0, 1, 1, 1, -1), 8),
            Rhomb(3, (0, -2, -1, 1, 2, 1), 16),
            Rhomb(3, (1, -1, 0, 0, 1, 0), 6),
            Rhomb(3, (1, -1, 0, 0, 1, 0), 16),
            Rhomb(3, (2, 0, 1, 0, 1, -1), 6),
            Rhomb(5, (0, 0, 0, 1, 1, 0), 10),
            Rhomb(7, (-1, -1, -1, 1, 1, 1), 0),
            Rhomb(7, (0, 0, -1, 1, 1, 1), 10),
            Rhomb(7, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(7, (0, 0, 0, 1, 1, 0), 0),
            Rhomb(7, (0, 0, 1, 1, 1, -1), 8),
            Rhomb(7, (1, 1, 1, 0, 0, -1), 0),
        ),
    },
    seed=(
        Rhomb(3, (-1, 0, 0, -1, 0, 0), 0),
        Rhomb(5, (0, 0, 0, 0, 0, 0), 4),
        Rhomb(5, (0, 0, 0, 0, 0, 0), 12),
        Rhomb(5, (0, 0, 1, 0, 1, -1), 8),
    ),
)


def build_harriss_9_fold_patch(patch_depth: int) -> AperiodicPatch:
    return RULE.build(patch_depth)
