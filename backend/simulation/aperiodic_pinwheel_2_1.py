"""Generator for the Pinwheel 2-1 substitution of the Tilings Encyclopedia.

One right triangle in two sizes. In each step both grow by ``sqrt(2 + sqrt(5))``,
about 2.058. The small one is then exactly as large as the large one was, and
stays whole. The large one splits into four large ones and one small one, which
lies at its right angle.

That fixes the triangle. The height onto its longest side cuts off the small
piece. A line from the foot of the height to the middle of the long leg cuts the
rest into two triangles with two equal sides, and each of those is two large
pieces, one the mirror image of the other. So a large piece is ``long / (2 * longest)`` of the whole, which has to be
``1 / growth``, and the small one ``short / longest``, which has to be
``1 / growth**2``. The long leg is therefore ``2 * growth`` times the short one,
about 4.116 times. With 4 the small tile would not grow to the size of the large
one, and there would be ever more sizes.

This is one of the tilings of L. Sadun, "Some Generalizations of the Pinwheel
Tiling" (1998), arXiv:math/9712263: the largest triangles split, in a triangle
where only two sizes come up. The original pinwheel in ``aperiodic_pinwheel.py``
is the one with a single size.

Source: https://tilings.math.uni-bielefeld.de/substitution/pinwheel-2-1/
"""

from __future__ import annotations

import math

from backend.simulation.aperiodic_exact_similarity import (
    ExactSimilaritySubstitution,
    Point,
    SimilaritySplits,
    Triangle,
)
from backend.simulation.aperiodic_family_manifest import (
    PINWHEEL_2_1_LARGE_KIND,
    PINWHEEL_2_1_SMALL_KIND,
    PINWHEEL_2_1_TILE_FAMILY,
)
from backend.simulation.aperiodic_support import AperiodicPatch

GROWTH = math.sqrt(2 + math.sqrt(5))
LONG_LEG = 2 * GROWTH

# The corners of the triangle, whose short leg is 1 long. Every triangle here lists its
# sharp corner first, then the right angle, then the third, as ``map_local`` needs.
_SHARP: Point = (0.0, 0.0)
_RIGHT: Point = (LONG_LEG, 0.0)
_THIRD: Point = (LONG_LEG, 1.0)
_TRIANGLE: Triangle = (_SHARP, _RIGHT, _THIRD)

# Where the height from the right angle meets the longest side, and the middles of the
# long leg and of the two sides that the height makes. LONG_LEG**2 + 1 is GROWTH**4.
_FOOT: Point = (LONG_LEG**3 / GROWTH**4, LONG_LEG**2 / GROWTH**4)
_LEG_MIDDLE: Point = (LONG_LEG / 2, 0.0)
_SIDE_MIDDLE: Point = (_FOOT[0] / 2, _FOOT[1] / 2)
_HEIGHT_MIDDLE: Point = ((_FOOT[0] + LONG_LEG) / 2, _FOOT[1] / 2)

_PIECES: tuple[tuple[str, Triangle], ...] = (
    (PINWHEEL_2_1_SMALL_KIND, (_RIGHT, _FOOT, _THIRD)),
    (PINWHEEL_2_1_LARGE_KIND, (_SHARP, _SIDE_MIDDLE, _LEG_MIDDLE)),
    (PINWHEEL_2_1_LARGE_KIND, (_LEG_MIDDLE, _HEIGHT_MIDDLE, _RIGHT)),
    (PINWHEEL_2_1_LARGE_KIND, (_LEG_MIDDLE, _HEIGHT_MIDDLE, _FOOT)),
    (PINWHEEL_2_1_LARGE_KIND, (_FOOT, _SIDE_MIDDLE, _LEG_MIDDLE)),
)

_SUBSTITUTION = ExactSimilaritySubstitution(
    base_triangle=_TRIANGLE,
    children=_PIECES,
    # Two large tiles that make a rectangle.
    roots=(_TRIANGLE, (_THIRD, (0.0, 1.0), _SHARP)),
    id_prefix="pinwheel-2-1",
    tile_family=PINWHEEL_2_1_TILE_FAMILY,
    root_kind=PINWHEEL_2_1_LARGE_KIND,
    inflation_factor=GROWTH,
    grows={PINWHEEL_2_1_SMALL_KIND: PINWHEEL_2_1_LARGE_KIND},
)

# Children 3 and 4 of a larger tile make the same rectangle as the two roots, and the
# other three lie around it.
SPLITS = SimilaritySplits(_SUBSTITUTION, child=4)


def build_pinwheel_2_1_patch(patch_depth: int) -> AperiodicPatch:
    """Build the patch: a rectangle of two large tiles, split ``patch_depth`` times."""
    return _SUBSTITUTION.build_patch(patch_depth)
