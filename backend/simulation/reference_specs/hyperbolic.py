from __future__ import annotations

from .types import ReferenceDepthExpectation, ReferenceFamilySpec

# Tiles within each number of rings, summed from OEIS A001354: 1, 7, 21, 56, 147, 385.
_TOTALS_73 = (1, 8, 29, 85, 232, 617)

HYPERBOLIC_REFERENCE_FAMILY_SPECS: dict[str, ReferenceFamilySpec] = {
    "hyperbolic-7-3": ReferenceFamilySpec(
        geometry="hyperbolic-7-3",
        display_name="Heptagons {7,3}",
        source_urls=(
            "https://en.wikipedia.org/wiki/Heptagonal_tiling",
            "https://commons.wikimedia.org/wiki/File:H2_tiling_237-1.png",
            "https://oeis.org/A001354",
        ),
        root_seed_policy="one heptagon",
        allowed_public_cell_kinds=("heptagon",),
        required_metadata=(),
        depth_expectations={
            rings: ReferenceDepthExpectation(
                exact_total_cells=total,
                expected_kind_counts=(("heptagon", total),),
            )
            for rings, total in enumerate(_TOTALS_73)
        },
        notes=(
            "Compared with the published picture: all 175 tiles it draws apart have the same "
            "neighbors, and their 696 corners lie on its lines.",
        ),
    ),
}
