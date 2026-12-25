"""Generator for Goodman-Strauss's 7-fold rhomb tiling.

The rhombs have sharp angles of 25.7, 51.4, and 77.1 degrees. Growing by
``2 + 2*cos(180/7)``, about 3.80, replaces each by whole rhombs, as in the published
rule. See ``backend/simulation/aperiodic_rhomb_substitution.py`` for how rules of
this sort work.

The seed is four rhombs around one corner. The group occurs in the tiling and is
there again after every step, so each patch continues the one before. Of the groups
that do this, it grows into one of the roundest patches.

Source: https://tilings.math.uni-bielefeld.de/substitution/goodman-strauss-7-fold-rhomb/
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND,
    GOODMAN_STRAUSS_7_FOLD_THIN_KIND,
    GOODMAN_STRAUSS_7_FOLD_TILE_FAMILY,
    GOODMAN_STRAUSS_7_FOLD_WIDE_KIND,
)
from backend.simulation.aperiodic_rhomb_substitution import Rhomb, RhombSubstitution
from backend.simulation.aperiodic_support import AperiodicPatch

RULE = RhombSubstitution(
    n=7,
    next_power=(-1, 1, -1, 1, -1, 1),
    growth=(0, 0, 1, -1),
    kinds={
        1: GOODMAN_STRAUSS_7_FOLD_THIN_KIND,
        3: GOODMAN_STRAUSS_7_FOLD_WIDE_KIND,
        5: GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND,
    },
    tile_family=GOODMAN_STRAUSS_7_FOLD_TILE_FAMILY,
    children={
        1: (
            Rhomb(1, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(1, (1, 1, 0, 0, 0, 0), 0),
            Rhomb(1, (1, 2, 1, 0, 0, 0), 8),
            Rhomb(1, (3, 0, 1, -1, 1, -1), 6),
            Rhomb(1, (3, 1, 2, -1, 1, -1), 0),
            Rhomb(3, (3, 1, 2, -1, 1, -1), 6),
            Rhomb(5, (2, 2, 0, 0, 0, 0), 2),
            Rhomb(5, (2, 2, 0, 0, 0, 0), 8),
            Rhomb(5, (2, 3, 1, 0, 0, 0), 8),
            Rhomb(5, (4, 1, 1, -1, 1, -1), 2),
        ),
        3: (
            Rhomb(1, (1, 1, 1, 1, 0, 0), 8),
            Rhomb(3, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(3, (0, 0, 1, 1, 1, 0), 0),
            Rhomb(3, (1, 0, 1, 1, 0, 0), 4),
            Rhomb(3, (1, 1, 0, 1, 0, 0), 10),
            Rhomb(3, (1, 1, 1, 1, 1, 0), 8),
            Rhomb(3, (1, 1, 1, 2, 1, 0), 10),
            Rhomb(3, (2, 0, 1, -1, 1, -1), 0),
            Rhomb(3, (2, 0, 2, 0, 1, -1), 6),
            Rhomb(3, (2, 0, 2, 0, 2, -1), 0),
            Rhomb(3, (3, 0, 2, 0, 1, -1), 4),
            Rhomb(5, (1, 0, 0, 1, 0, 0), 2),
            Rhomb(5, (1, 0, 0, 1, 0, 0), 10),
            Rhomb(5, (1, 0, 1, 2, 1, 0), 10),
            Rhomb(5, (2, 0, 2, 0, 2, -1), 6),
            Rhomb(5, (3, 0, 1, 0, 1, -1), 2),
        ),
        5: (
            Rhomb(1, (0, 2, -1, 1, 0, 3), 12),
            Rhomb(1, (1, 0, 0, 0, 1, 1), 6),
            Rhomb(1, (1, 1, 0, 0, 0, 1), 12),
            Rhomb(1, (3, 0, 1, -1, 2, 0), 6),
            Rhomb(3, (0, 1, -1, 1, 0, 3), 12),
            Rhomb(3, (1, 0, 0, 0, 0, 1), 4),
            Rhomb(3, (1, 0, 0, 0, 0, 1), 12),
            Rhomb(3, (1, 1, 0, 0, 1, 1), 8),
            Rhomb(3, (3, 0, 1, -1, 1, 0), 4),
            Rhomb(5, (-1, 1, -1, 1, 0, 2), 0),
            Rhomb(5, (0, 0, 0, 0, 0, 0), 0),
            Rhomb(5, (0, 2, -1, 1, 0, 2), 8),
            Rhomb(5, (1, 1, 0, 0, 1, 1), 0),
            Rhomb(5, (2, 0, 1, -1, 1, -1), 0),
            Rhomb(5, (2, 0, 1, -1, 2, 0), 6),
        ),
    },
    seed=(
        Rhomb(3, (-1, 0, 0, 0, 0, 0), 0),
        Rhomb(3, (0, 0, 0, 0, -1, 0), 4),
        Rhomb(3, (0, 1, 0, 0, 0, 0), 8),
        Rhomb(5, (0, 0, 0, 1, 0, 0), 10),
    ),
)


def build_goodman_strauss_7_fold_patch(patch_depth: int) -> AperiodicPatch:
    return RULE.build(patch_depth)
