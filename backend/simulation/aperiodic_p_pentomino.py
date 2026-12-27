"""P-pentomino rep-4 substitution tiling.

The P-pentomino (a 2x2 square block plus one unit cell on top) is the *unique*
rep-4 pentomino: four half-scale copies exactly tile a double-scale copy. Every
other pentomino (L, Y, F, T, N, W, Z) fails rep-4, verified by exhaustive exact
cover of the doubled tile. Iterating the dissection is a self-similar
(limit-periodic) substitution tiling, the pentomino member of the rep-4
polyomino series alongside the L-tromino ``chair`` and the ``l-tetromino``.

Geometry is exact on the integer lattice. The canonical tile occupies the unit
cells {(0,0), (1,0), (0,1), (1,1), (0,2)} with outline ``_BASE_POLYGON``. The
rep-4 dissection (``_CHILDREN``) was found by exhaustive exact cover
of the doubled tile and re-derived in the geometric (polygon) convention so the
affine recursion reproduces it exactly; the unit tests assert area conservation,
congruence to the prototile, and a gap/overlap-free cover.

The rendered representative patch starts from two P-pentomino supertiles that
form a 4-by-3 rectangle less a 2-by-1 corner, then applies the same substitution
to each root, so the default view fills the canvas instead of a lone pentomino.
The two also lie like this in larger supertiles, so the tiling goes on past them.

Unlike the L-tetromino (whose substitution closes over the four-element Klein
group), the P-pentomino is chiral, so its substitution closes over the full
eight-element dihedral group D4 -- every rotation and reflection appears.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    P_PENTOMINO_KIND,
    P_PENTOMINO_TILE_FAMILY,
)
from backend.simulation.aperiodic_rep4_polyomino import (
    Matrix,
    Rep4Child,
    Rep4PolyominoSubstitution,
    RootSeed,
)
from backend.simulation.aperiodic_support import AperiodicPatch, Vec

# Outline of the canonical P-pentomino (cells {(0,0),(1,0),(0,1),(1,1),(0,2)}).
_BASE_POLYGON: tuple[Vec, ...] = (
    Vec(0.0, 0.0),
    Vec(2.0, 0.0),
    Vec(2.0, 2.0),
    Vec(1.0, 2.0),
    Vec(1.0, 3.0),
    Vec(0.0, 3.0),
)

# All eight dihedral (D4) orientations the substitution closes over, in
# orientation-token order. 0-3 are rotations, 4-7 are reflections.
_ORIENTATIONS: tuple[Matrix, ...] = (
    (1, 0, 0, 1),  # identity
    (0, -1, 1, 0),  # 90 degree rotation
    (-1, 0, 0, -1),  # 180 degree rotation
    (0, 1, -1, 0),  # 270 degree rotation
    (-1, 0, 0, 1),  # reflection across the y axis
    (1, 0, 0, -1),  # reflection across the x axis
    (0, 1, 1, 0),  # reflection across y = x
    (0, -1, -1, 0),  # reflection across y = -x
)

# Two canonical P-pentomino supertiles in a 4x3 rectangle less a 2x1 corner.
# Each root is substituted independently by the same rep-4 rule.
_ROOTS: tuple[RootSeed, ...] = (
    ("root0", _ORIENTATIONS[1], 5.0, 0.0),
    ("root1", _ORIENTATIONS[5], 1.0, 3.0),
)

# Canonical rep-4 children as (matrix, translation) in the doubled-tile frame.
# Each child is matrix @ base_polygon + translation; halving the arrangement
# tiles the unit parent. Derived in the geometric (polygon) convention and
# verified exhaustively by the unit tests.
_CHILDREN: tuple[Rep4Child, ...] = (
    ((1, 0, 0, -1), (0, 3)),
    ((1, 0, 0, -1), (0, 6)),
    ((0, -1, 1, 0), (4, 0)),
    ((0, -1, -1, 0), (4, 4)),
)

P_PENTOMINO_SUBSTITUTION = Rep4PolyominoSubstitution(
    id_prefix="p-pentomino",
    kind=P_PENTOMINO_KIND,
    tile_family=P_PENTOMINO_TILE_FAMILY,
    base_polygon=_BASE_POLYGON,
    orientations=_ORIENTATIONS,
    children=_CHILDREN,
    roots=_ROOTS,
)

# The third piece of a tile lies a quarter turn from it.
SPLITS = P_PENTOMINO_SUBSTITUTION.splits(loop=(2,))


def build_p_pentomino_patch(patch_depth: int) -> AperiodicPatch:
    return P_PENTOMINO_SUBSTITUTION.build_patch(patch_depth)
