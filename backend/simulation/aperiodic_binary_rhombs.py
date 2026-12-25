"""Generator for the binary tiling of Godreche, Lancon, and Billard.

The two Penrose rhombs, with sharp angles of 36 and 72 degrees, in another
arrangement. The corners that meet at a point are either all 36 or 108 degrees, or
all 72 or 144 degrees, which gives the tiling its name.

Growing by ``2*cos(18)``, about 1.9, replaces a thin rhomb by one wide and two thin
ones, and a wide rhomb by three wide and one thin. The published arrows settle how
every piece stands. In exact numbers the growth is ``1 + 1/z``, which also turns the
patch by 18 degrees, so that all sides keep pointing along powers of z. See
``backend/simulation/aperiodic_rhomb_substitution.py`` for how rules of this sort work.

The seed is five wide rhombs around one corner. The group occurs in the tiling and is
there again after every step, so each patch continues the one before.

Source: https://tilings.math.uni-bielefeld.de/substitution/binary/
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    BINARY_RHOMBS_THIN_KIND,
    BINARY_RHOMBS_TILE_FAMILY,
    BINARY_RHOMBS_WIDE_KIND,
)
from backend.simulation.aperiodic_rhomb_substitution import Rhomb, RhombSubstitution
from backend.simulation.aperiodic_support import AperiodicPatch

RULE = RhombSubstitution(
    n=5,
    next_power=(-1, 1, -1, 1),
    growth=(0, -1),
    kinds={1: BINARY_RHOMBS_THIN_KIND, 3: BINARY_RHOMBS_WIDE_KIND},
    tile_family=BINARY_RHOMBS_TILE_FAMILY,
    children={
        1: (
            Rhomb(1, (1, 0, 0, 0), 0),
            Rhomb(1, (3, -1, 1, -1), 4),
            Rhomb(3, (2, 1, 0, 0), 6),
        ),
        3: (
            Rhomb(1, (1, 0, 1, 1), 8),
            Rhomb(3, (0, 0, 1, 0), 0),
            Rhomb(3, (1, 0, 0, 0), 2),
            Rhomb(3, (2, -1, 2, -1), 4),
        ),
    },
    seed=(
        Rhomb(3, (0, 0, 0, -1), 0),
        Rhomb(3, (1, 0, 0, 0), 2),
        Rhomb(3, (0, 0, 1, 0), 4),
        Rhomb(3, (-1, 1, -1, 1), 6),
        Rhomb(3, (0, -1, 0, 0), 8),
    ),
)


def build_binary_rhombs_patch(patch_depth: int) -> AperiodicPatch:
    return RULE.build(patch_depth)
