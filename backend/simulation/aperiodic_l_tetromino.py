"""L-tetromino rep-4 substitution tiling.

The L-tetromino (four unit squares in an L) is a rep-4 rep-tile: four
half-scale copies exactly tile a double-scale copy. Iterating that dissection
is a self-similar (limit-periodic) substitution tiling, the tetromino analogue
of the shipped ``chair`` (which is the L-*tromino* rep-4 substitution).

Geometry is exact on the integer lattice. The canonical tile occupies the unit
cells {(0,0), (0,1), (0,2), (1,0)} -- a vertical three-bar plus a foot -- with
outline ``_BASE_POLYGON``. The rep-4 dissection (``_CHILDREN``) was
found by exhaustive exact cover of the doubled tile and is verified by the unit
tests (area conservation, congruence to the prototile, gap/overlap-free cover).
The rendered representative patch starts from two reflected supertiles that
form a compact 4-by-2 rectangle, then applies the same substitution to each
root. That seed avoids a tall, sparse default view while preserving the exact
prototile substitution.

The substitution closes over exactly four orientations -- the Klein four-group
{identity, 180 deg rotation, and the two diagonal reflections} -- and every
tile yields one child of each orientation, so each orientation token is equally
represented at every depth >= 1.
"""

from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    L_TETROMINO_KIND,
    L_TETROMINO_TILE_FAMILY,
)
from backend.simulation.aperiodic_rep4_polyomino import (
    Matrix,
    Rep4Child,
    Rep4PolyominoSubstitution,
    RootSeed,
)
from backend.simulation.aperiodic_support import AperiodicPatch, Vec

# Outline of the canonical L-tetromino (cells {(0,0),(0,1),(0,2),(1,0)}).
_BASE_POLYGON: tuple[Vec, ...] = (
    Vec(0.0, 0.0),
    Vec(2.0, 0.0),
    Vec(2.0, 1.0),
    Vec(1.0, 1.0),
    Vec(1.0, 3.0),
    Vec(0.0, 3.0),
)

# The four orientations the substitution closes over (Klein four-group), in
# orientation-token order.
_ORIENTATIONS: tuple[Matrix, ...] = (
    (1, 0, 0, 1),  # identity
    (-1, 0, 0, -1),  # 180 degree rotation
    (0, 1, 1, 0),  # reflection across y = x
    (0, -1, -1, 0),  # reflection across y = -x
)

# Two canonical L-tetromino supertiles arranged as a 4x2 horizontal rectangle.
# Each root is substituted independently by the same rep-4 rule.
_ROOTS: tuple[RootSeed, ...] = (
    ("root0", _ORIENTATIONS[2], 0.0, 0.0),
    ("root1", _ORIENTATIONS[3], 4.0, 2.0),
)

# Canonical rep-4 children as (matrix, translation) in the doubled-tile frame.
# Each child is matrix @ base_polygon + translation; halving the arrangement
# tiles the unit parent. Verified exhaustively by the unit tests.
_CHILDREN: tuple[Rep4Child, ...] = (
    ((0, 1, 1, 0), (0, 0)),
    ((1, 0, 0, 1), (0, 2)),
    ((-1, 0, 0, -1), (2, 6)),
    ((0, -1, -1, 0), (4, 2)),
)

L_TETROMINO_SUBSTITUTION = Rep4PolyominoSubstitution(
    id_prefix="l-tetromino",
    kind=L_TETROMINO_KIND,
    tile_family=L_TETROMINO_TILE_FAMILY,
    base_polygon=_BASE_POLYGON,
    orientations=_ORIENTATIONS,
    children=_CHILDREN,
    roots=_ROOTS,
)

# The third piece of a tile lies half a turn from it, and well inside.
SPLITS = L_TETROMINO_SUBSTITUTION.splits(loop=(2,))


def build_l_tetromino_patch(patch_depth: int) -> AperiodicPatch:
    return L_TETROMINO_SUBSTITUTION.build_patch(patch_depth)
