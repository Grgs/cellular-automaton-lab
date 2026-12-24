from __future__ import annotations

from itertools import accumulate

from .types import ReferenceDepthExpectation, ReferenceFamilySpec

_WIKIPEDIA = "https://en.wikipedia.org/wiki/"
_COMMONS = "https://commons.wikimedia.org/wiki/File:"


def _spec(
    geometry: str,
    name: str,
    kind: str,
    rings: tuple[int, ...],
    source_urls: tuple[str, ...],
    notes: tuple[str, ...],
) -> ReferenceFamilySpec:
    return ReferenceFamilySpec(
        geometry=geometry,
        display_name=name,
        source_urls=source_urls,
        root_seed_policy=f"one {kind}",
        allowed_public_cell_kinds=(kind,),
        required_metadata=(),
        depth_expectations={
            depth: ReferenceDepthExpectation(
                exact_total_cells=total,
                expected_kind_counts=((kind, total),),
            )
            for depth, total in enumerate(accumulate(rings))
        },
        notes=notes,
    )


def _picture_note(tiles: int, corners: int) -> str:
    return (
        f"Compared with the published picture: all {tiles} tiles it draws apart have the same "
        f"neighbors, and their {corners} corners lie on its lines."
    )


HYPERBOLIC_REFERENCE_FAMILY_SPECS: dict[str, ReferenceFamilySpec] = {
    "hyperbolic-7-3": _spec(
        "hyperbolic-7-3",
        "Heptagons {7,3}",
        "heptagon",
        (1, 7, 21, 56, 147, 385),
        (
            f"{_WIKIPEDIA}Heptagonal_tiling",
            f"{_COMMONS}H2_tiling_237-1.png",
            "https://oeis.org/A001354",
        ),
        (_picture_note(175, 696),),
    ),
    "hyperbolic-8-3": _spec(
        "hyperbolic-8-3",
        "Octagons {8,3}",
        "octagon",
        (1, 8, 32, 120, 448),
        (f"{_WIKIPEDIA}Octagonal_tiling", f"{_COMMONS}H2_tiling_238-1.png"),
        (
            _picture_note(73, 355),
            "With p-gons three at a corner, p >= 6, a tile has two neighbors in its own ring and "
            "one or two in the ring before, so rings follow a(n+1) = (p-4) a(n) - a(n-1). OEIS "
            "A001354 is the case p = 7.",
        ),
    ),
    "hyperbolic-5-4": _spec(
        "hyperbolic-5-4",
        "Pentagons {5,4}",
        "pentagon",
        (1, 5, 15, 40, 105, 275),
        (
            f"{_WIKIPEDIA}Order-4_pentagonal_tiling",
            f"{_COMMONS}H2_tiling_245-1.png",
            "https://oeis.org/A054888",
        ),
        (_picture_note(95, 241),),
    ),
    "hyperbolic-4-5": _spec(
        "hyperbolic-4-5",
        "Squares {4,5}",
        "square",
        (1, 4, 12, 28, 64, 148, 340),
        (
            f"{_WIKIPEDIA}Order-5_square_tiling",
            f"{_COMMONS}H2_tiling_245-4.png",
            "https://oeis.org/A377322",
        ),
        (_picture_note(141, 237),),
    ),
    "hyperbolic-3-7": _spec(
        "hyperbolic-3-7",
        "Triangles {3,7}",
        "triangle",
        (1, 3, 6, 12, 18, 30, 45, 72, 111, 174, 270),
        (
            f"{_WIKIPEDIA}Order-7_triangular_tiling",
            f"{_COMMONS}H2_tiling_237-4.png",
        ),
        (
            _picture_note(297, 239),
            "Its tiles are the corners of {7,3}, and a test counts those by their distance.",
        ),
    ),
}
