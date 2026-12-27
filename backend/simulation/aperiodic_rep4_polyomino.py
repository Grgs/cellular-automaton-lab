"""Shared rep-4 polyomino substitution.

A rep-4 polyomino is tiled exactly by four half-scale copies of itself.
Iterating that dissection gives a self-similar (limit-periodic) substitution
tiling. Family modules declare the prototile, its orientations, and the
dissection as a ``Rep4PolyominoSubstitution``; this module owns the recursion.
"""

from __future__ import annotations

from dataclasses import dataclass

from backend.simulation.aperiodic_split_loop import Placed, Shape, SplitRule
from backend.simulation.aperiodic_support import (
    AperiodicPatch,
    PatchRecord,
    Vec,
    encode_float,
    patch_from_records,
    polygon_centroid,
    rounded_point,
)

# A 2x2 integer matrix (a, b, c, d): (x, y) -> (a*x + b*y, c*x + d*y).
Matrix = tuple[int, int, int, int]

IDENTITY: Matrix = (1, 0, 0, 1)

# A root supertile: id path, orientation, and (x, y) offset.
RootSeed = tuple[str, Matrix, float, float]

# A child in the doubled-tile frame: matrix @ base_polygon + translation.
Rep4Child = tuple[Matrix, tuple[int, int]]


def matrix_multiply(left: Matrix, right: Matrix) -> Matrix:
    a, b, c, d = left
    e, f, g, h = right
    return (a * e + b * g, a * f + b * h, c * e + d * g, c * f + d * h)


def matrix_apply(matrix: Matrix, x: float, y: float) -> tuple[float, float]:
    a, b, c, d = matrix
    return (a * x + b * y, c * x + d * y)


def _placed(matrix: Matrix, x: float, y: float) -> Placed:
    a, b, c, d = matrix
    # Where the matrix takes one step to the right says how far it turns.
    return Placed(
        "tile", {(1, 0): 0, (0, 1): 1, (-1, 0): 2, (0, -1): 3}[a, c], (x, y), a * d < b * c
    )


@dataclass(frozen=True)
class Rep4PolyominoSubstitution:
    """One rep-4 polyomino family.

    ``orientations`` lists every orientation the substitution closes over; a
    tile's orientation token is its index in that tuple.
    """

    id_prefix: str
    kind: str
    tile_family: str
    base_polygon: tuple[Vec, ...]
    orientations: tuple[Matrix, ...]
    children: tuple[Rep4Child, ...]
    roots: tuple[RootSeed, ...]

    def collect_records(
        self, patch_depth: int, *, roots: tuple[RootSeed, ...] | None = None
    ) -> list[PatchRecord]:
        """Subdivide ``roots`` (the family's default seed if omitted)."""
        records: list[PatchRecord] = []
        for path, matrix, offset_x, offset_y in self.roots if roots is None else roots:
            self._collect(max(0, int(patch_depth)), matrix, 1.0, offset_x, offset_y, path, records)
        return records

    def build_patch(self, patch_depth: int) -> AperiodicPatch:
        depth = max(0, int(patch_depth))
        return patch_from_records(
            depth, self.collect_records(depth), neighbor_mode="segment_overlap"
        )

    def splits(self, *, loop: tuple[int, ...], root: int = 0) -> SplitRule:
        """Return how tiles split, with a loop from one of the roots back to it."""
        _, matrix, x, y = self.roots[root]
        corners = tuple((vertex.x, vertex.y) for vertex in self.base_polygon)
        return SplitRule(
            turns=4,
            growth=((2, 0),),
            pieces={"tile": tuple(_placed(child, *at) for child, at in self.children)},
            shapes={"tile": (Shape(self.id_prefix, self.kind, corners),)},
            loop=loop,
            # Boards of every depth are the same size, so their tiles are ever smaller.
            seed=lambda depth: (_placed(matrix, x * 2**depth, y * 2**depth), depth),
            frame=lambda depth: (0.5**depth, False),
        )

    def _collect(
        self,
        remaining_depth: int,
        matrix: Matrix,
        scale: float,
        offset_x: float,
        offset_y: float,
        path: str,
        records: list[PatchRecord],
    ) -> None:
        if remaining_depth <= 0:
            records.append(self._record(path, matrix, scale, offset_x, offset_y))
            return
        child_scale = scale / 2.0
        for index, (child_matrix, (grid_x, grid_y)) in enumerate(self.children):
            shift_x, shift_y = matrix_apply(matrix, grid_x, grid_y)
            self._collect(
                remaining_depth - 1,
                matrix_multiply(matrix, child_matrix),
                child_scale,
                offset_x + child_scale * shift_x,
                offset_y + child_scale * shift_y,
                f"{path}.child{index}",
                records,
            )

    def _record(
        self, path: str, matrix: Matrix, scale: float, offset_x: float, offset_y: float
    ) -> PatchRecord:
        token = self.orientations.index(matrix)
        polygon: list[Vec] = []
        for vertex in self.base_polygon:
            x, y = matrix_apply(matrix, vertex.x, vertex.y)
            polygon.append(Vec(offset_x + scale * x, offset_y + scale * y))
        return {
            "id": (
                f"{self.id_prefix}:{path}:o{token}:s{encode_float(scale)}:"
                f"{encode_float(offset_x)}:{encode_float(offset_y)}"
            ),
            "kind": self.kind,
            "tile_family": self.tile_family,
            "center": rounded_point(polygon_centroid(polygon)),
            "vertices": tuple(rounded_point(vertex) for vertex in polygon),
            "orientation_token": str(token),
        }
