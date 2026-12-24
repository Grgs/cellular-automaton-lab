from __future__ import annotations

import argparse
from collections.abc import Iterable
from pathlib import Path

from backend.simulation.periodic_face_tilings import (
    PERIODIC_FACE_TILING_GEOMETRIES,
    PeriodicFaceCell,
    get_periodic_face_tiling_descriptor,
)
from backend.simulation.periodic_neighbor_maps import (
    NeighborMap,
    installed_neighbor_key,
    installed_neighbor_map,
    installed_with_key,
    neighbor_map,
)
from tools.sketch_tiling import SketchInput, build_patch, load_sketch


def sketch_neighbor_map(sketch: SketchInput) -> NeighborMap:
    def build_cells(width: int, height: int) -> Iterable[PeriodicFaceCell]:
        return build_patch(sketch, width, height)

    return neighbor_map(
        build_cells,
        alternating_rows=sketch.lattice_skew_x is None and sketch.row_offset_x != 0,
    )


def _name(geometry: str) -> str:
    if geometry == "hex":
        return "Hexagonal (hex)"
    return f"{get_periodic_face_tiling_descriptor(geometry).label} ({geometry})"


def _describe_counts(tiling: NeighborMap) -> str:
    counts = tiling.neighbor_counts()
    cells = sum(counts.values())
    mean = sum(size * count for size, count in counts.items()) / cells
    parts = ", ".join(f"{count} of {cells} with {size}" for size, count in counts.items())
    return f"{mean:.2f} on average ({parts})"


def describe_sketch(sketch: SketchInput) -> list[str]:
    tiling = sketch_neighbor_map(sketch)
    twins = [name for name in installed_with_key(tiling.key()) if name != sketch.geometry]
    duals = installed_with_key(tiling.dual().key())
    lines = [f"neighbors per cell: {_describe_counts(tiling)}"]
    if twins:
        lines.append("SAME NEIGHBORS as " + ", ".join(map(_name, twins)))
        lines.append(
            "  A rule that counts neighbors cannot tell them apart; only the shapes differ."
        )
    else:
        lines.append("no installed tiling has the same neighbors")
    if duals:
        lines.append("dual of " + ", ".join(map(_name, duals)))
    return lines


def describe_catalog() -> list[str]:
    groups: dict[object, list[str]] = {}
    for geometry in PERIODIC_FACE_TILING_GEOMETRIES:
        groups.setdefault(installed_neighbor_key(geometry), []).append(geometry)
    lines = [
        f"{len(PERIODIC_FACE_TILING_GEOMETRIES)} periodic tilings, "
        f"{len(groups)} different neighbor patterns",
        "",
        "Same neighbors, so one tiling to a rule that counts them:",
    ]
    for members in groups.values():
        if len(members) > 1:
            lines.append("  " + " = ".join(map(_name, members)))
    lines += ["", "Duals, where the corners of one are the cells of the other:"]
    listed: set[object] = set()
    for key, members in groups.items():
        dual_key = installed_neighbor_map(members[0]).dual().key()
        duals = installed_with_key(dual_key)
        if duals and dual_key not in listed:
            listed.add(key)
            lines.append(
                "  " + " = ".join(map(_name, members)) + "  <->  " + " = ".join(map(_name, duals))
            )
    return lines


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Compare who neighbors whom, exactly, across the installed periodic tilings.",
    )
    parser.add_argument(
        "sketch", type=Path, nargs="?", help="Compare this sketch .py file with the catalog instead"
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    lines = describe_sketch(load_sketch(args.sketch)) if args.sketch else describe_catalog()
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
