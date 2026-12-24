"""Exact comparison of who neighbors whom in periodic tilings.

A rule that counts neighbors sees a tiling only as a graph: cells, and which cells
touch. Two tilings with the same graph are one tiling to such a rule, whatever shape
their cells have.

A tiling is held here as its map: one *dart* for each place where a cell meets a
neighbor, for the cells of one repeating unit. Turning to the cell's next dart and
crossing to the neighbor's side of the same contact are both permutations of the
darts. The plane has no holes, so the number of neighbors around every cell and the
number of cells around every corner decide the whole map. Two maps are therefore the
same exactly when some dart in each gives the same counts along every path of turns
and crossings, which merging indistinguishable darts settles without sampling a patch.
"""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from functools import cache

from backend.simulation.periodic_face_tilings import (
    PERIODIC_FACE_TILING_GEOMETRIES,
    PeriodicFaceCell,
    get_periodic_face_tiling_descriptor,
)

# Patch of repeating units to read, and the unit in it that stands for them all. The
# margin of two units keeps every neighbor of that unit's cells inside the patch.
_PATCH_SIZE = 6
_HOME = 2
# How far apart two edges may lie and still be one contact, relative to edge length.
_CONTACT_TOLERANCE = 1e-3

type MapKey = tuple[tuple[int, int, int, int], ...]
type _LatticeCell = tuple[str, int, int]


@dataclass(frozen=True)
class NeighborMap:
    """A tiling's darts: ``turn`` gives the cell's next contact, ``cross`` the other side."""

    turn: tuple[int, ...]
    cross: tuple[int, ...]

    def dual(self) -> NeighborMap:
        """The map with corners as cells: two corners are neighbors when an edge joins them."""
        return NeighborMap(
            turn=tuple(self.turn[self.cross[dart]] for dart in range(len(self.turn))),
            cross=self.cross,
        )

    def mirrored(self) -> NeighborMap:
        backward = [0] * len(self.turn)
        for dart, following in enumerate(self.turn):
            backward[following] = dart
        return NeighborMap(turn=tuple(backward), cross=self.cross)

    def neighbor_counts(self) -> dict[int, int]:
        """How many cells of one repeating unit have each number of neighbors."""
        darts = Counter(_orbit_sizes(self.turn))
        return {size: count // size for size, count in sorted(darts.items())}

    def key(self) -> MapKey:
        """Equal for two maps exactly when they are the same map or mirror images."""
        return min(_canonical_key(self), _canonical_key(self.mirrored()))


def _orbit_sizes(permutation: tuple[int, ...]) -> tuple[int, ...]:
    sizes = [0] * len(permutation)
    for start in range(len(permutation)):
        if sizes[start]:
            continue
        orbit = [start]
        while (following := permutation[orbit[-1]]) != start:
            orbit.append(following)
        for dart in orbit:
            sizes[dart] = len(orbit)
    return tuple(sizes)


def _canonical_key(tiling: NeighborMap) -> MapKey:
    counts = list(
        zip(_orbit_sizes(tiling.turn), _orbit_sizes(tiling.dual().turn), strict=True),
    )

    # Split the darts until no turn or crossing tells two of one class apart.
    classes: list[int] = _numbered(counts)
    while True:
        refined = _numbered(
            (own, classes[tiling.turn[dart]], classes[tiling.cross[dart]])
            for dart, own in enumerate(classes)
        )
        if max(refined) == max(classes):
            break
        classes = refined
    sample = {own: dart for dart, own in enumerate(classes)}

    def read_from(start: int) -> MapKey:
        order = {start: 0}
        queue = [start]
        entries: list[tuple[int, int, int, int]] = []
        for own in queue:
            dart = sample[own]
            steps = (classes[tiling.turn[dart]], classes[tiling.cross[dart]])
            for following in steps:
                if following not in order:
                    order[following] = len(order)
                    queue.append(following)
            entries.append((*counts[dart], order[steps[0]], order[steps[1]]))
        return tuple(entries)

    return min(read_from(start) for start in sample)


def _numbered(values: Iterable[object]) -> list[int]:
    numbers: dict[object, int] = {}
    return [numbers.setdefault(value, len(numbers)) for value in values]


def neighbor_map(
    build_cells: Callable[[int, int], Iterable[PeriodicFaceCell]],
    *,
    alternating_rows: bool = False,
) -> NeighborMap:
    """Read one repeating unit of a tiling: a unit cell, or two rows of bricks."""
    rows = 2 if alternating_rows else 1
    cells = {_lattice_cell(cell): cell for cell in build_cells(_PATCH_SIZE, _PATCH_SIZE)}
    by_id = {cell.id: key for key, cell in cells.items()}

    darts: dict[tuple[_LatticeCell, _LatticeCell], int] = {}
    turns: list[int] = []
    for key, cell in cells.items():
        if key[1] != _HOME or not _HOME <= key[2] < _HOME + rows:
            continue
        around = _neighbors_around(cell, {by_id[other]: other for other in cell.neighbors}, cells)
        first = len(turns)
        for index, other in enumerate(around):
            darts[key, other] = first + index
            turns.append(first + (index + 1) % len(around))

    crossings = [0] * len(turns)
    for (own, other), dart in darts.items():
        home_row = _HOME + (other[2] - _HOME) % rows
        shift = (_HOME - other[1], home_row - other[2])
        facing = darts.get(
            ((other[0], _HOME, home_row), (own[0], own[1] + shift[0], own[2] + shift[1]))
        )
        if facing is None:
            raise ValueError(f"Cell {own} neighbors {other}, but not the other way round.")
        crossings[dart] = facing

    tiling = NeighborMap(turn=tuple(turns), cross=tuple(crossings))
    # One repeating unit of the plane is a torus, where these always cancel.
    cell_count = sum(1 / size for size in _orbit_sizes(tiling.turn))
    corner_count = sum(1 / size for size in _orbit_sizes(tiling.dual().turn))
    if round(cell_count + corner_count) != len(turns) // 2:
        raise ValueError("The neighbors around some cell or corner do not close up.")
    return tiling


def _lattice_cell(cell: PeriodicFaceCell) -> _LatticeCell:
    column, row = cell.id.split(":")[-2:]
    return cell.slot, int(column), int(row)


def _neighbors_around(
    cell: PeriodicFaceCell,
    neighbors: dict[_LatticeCell, str],
    cells: dict[_LatticeCell, PeriodicFaceCell],
) -> list[_LatticeCell]:
    """The cell's neighbors in the order its boundary meets them, counterclockwise."""
    vertices = cell.vertices
    if _signed_area(vertices) < 0:
        vertices = vertices[::-1]
    contacts = sorted(
        (position, other)
        for other in neighbors
        for position in _contact_positions(vertices, cells[other].vertices)
    )
    around: list[_LatticeCell] = []
    for _, other in contacts:
        # A contact can run past a corner that only a straight edge has.
        if not around or around[-1] != other:
            around.append(other)
    if len(around) > 1 and around[0] == around[-1]:
        around.pop()
    if len(around) != len(neighbors) or set(around) != set(neighbors):
        raise ValueError(f"Cell {cell.id} does not meet each of its neighbors exactly once.")
    return around


def _signed_area(vertices: tuple[tuple[float, float], ...]) -> float:
    return sum(
        ax * by - bx * ay
        for (ax, ay), (bx, by) in zip(vertices, vertices[1:] + vertices[:1], strict=True)
    )


def _contact_positions(
    vertices: tuple[tuple[float, float], ...],
    others: tuple[tuple[float, float], ...],
) -> list[float]:
    """Where along ``vertices`` the other polygon shares a stretch of edge."""
    positions: list[float] = []
    for index, (ax, ay) in enumerate(vertices):
        bx, by = vertices[(index + 1) % len(vertices)]
        length = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax) / length, (by - ay) / length
        for (px, py), (qx, qy) in zip(others, others[1:] + others[:1], strict=True):
            if (
                max(abs((x - ax) * uy - (y - ay) * ux) for x, y in ((px, py), (qx, qy)))
                > _CONTACT_TOLERANCE * length
            ):
                continue
            ends = sorted((x - ax) * ux + (y - ay) * uy for x, y in ((px, py), (qx, qy)))
            start, end = max(0.0, ends[0]), min(length, ends[1])
            if end - start > _CONTACT_TOLERANCE * length:
                positions.append(index + (start + end) / (2 * length))
    return positions


# Every hexagon meets six others and every corner joins three, so one dart stands for all.
HEX_GRID_KEY: MapKey = ((6, 3, 0, 0),)


@cache
def installed_neighbor_map(geometry: str) -> NeighborMap:
    descriptor = get_periodic_face_tiling_descriptor(geometry)
    return neighbor_map(
        descriptor.build_faces,
        alternating_rows=descriptor.lattice_skew_x is None and descriptor.row_offset_x != 0,
    )


@cache
def installed_neighbor_key(geometry: str) -> MapKey:
    return installed_neighbor_map(geometry).key()


def installed_with_key(key: MapKey) -> tuple[str, ...]:
    """The hexagon grid and periodic tilings with this map, which are one tiling to a rule."""
    matches = tuple(
        geometry
        for geometry in PERIODIC_FACE_TILING_GEOMETRIES
        if installed_neighbor_key(geometry) == key
    )
    return ("hex", *matches) if key == HEX_GRID_KEY else matches
