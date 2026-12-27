from __future__ import annotations

import math

from backend.simulation.aperiodic_family_manifest import (
    PINWHEEL_2_1_GEOMETRY,
    PINWHEEL_2_1_LARGE_KIND,
    PINWHEEL_2_1_SMALL_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

# The long leg is twice as many times the short one as tiles grow in each step.
_LONG_LEG = 2 * math.sqrt(2 + math.sqrt(5))
_PINWHEEL_2_1_SIDE_RATIOS = (1.0, _LONG_LEG, math.hypot(1.0, _LONG_LEG))

SPECS = {
    PINWHEEL_2_1_GEOMETRY: ReferenceFamilySpec(
        geometry=PINWHEEL_2_1_GEOMETRY,
        display_name=_reference_label(PINWHEEL_2_1_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/pinwheel-2-1/",),
        root_seed_policy="paired right triangles forming a rectangle",
        allowed_public_cell_kinds=_public_cell_kinds(PINWHEEL_2_1_GEOMETRY),
        required_metadata=(
            MetadataRequirement(
                kind=PINWHEEL_2_1_SMALL_KIND,
                fields=("tile_family", "orientation_token", "chirality_token"),
            ),
            MetadataRequirement(
                kind=PINWHEEL_2_1_LARGE_KIND,
                fields=("tile_family", "orientation_token", "chirality_token"),
            ),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                expected_triangle_side_ratios=_PINWHEEL_2_1_SIDE_RATIOS,
                exact_total_cells=2,
                expected_kind_counts=((PINWHEEL_2_1_LARGE_KIND, 2),),
                required_kinds=(PINWHEEL_2_1_LARGE_KIND,),
                required_adjacency_pairs=((PINWHEEL_2_1_LARGE_KIND, PINWHEEL_2_1_LARGE_KIND),),
                # Both paired roots are listed in canonical (small, right,
                # large) order so the subdivision is a similarity; this
                # makes both seed triangles ``left`` chirality. Chirality
                # variety emerges at depth 1+ where the substitution rule
                # produces children of both chiralities.
                min_unique_chirality_tokens=1,
                min_unique_orientation_tokens=2,
            ),
            1: ReferenceDepthExpectation(
                expected_triangle_side_ratios=_PINWHEEL_2_1_SIDE_RATIOS,
                exact_total_cells=10,
                # One small + four large per root x two roots = 2 small +
                # 8 large. Entries sorted alphabetically (verifier compares
                # tuples).
                expected_kind_counts=(
                    (PINWHEEL_2_1_LARGE_KIND, 8),
                    (PINWHEEL_2_1_SMALL_KIND, 2),
                ),
                required_kinds=(PINWHEEL_2_1_SMALL_KIND, PINWHEEL_2_1_LARGE_KIND),
                required_adjacency_pairs=((PINWHEEL_2_1_LARGE_KIND, PINWHEEL_2_1_LARGE_KIND),),
                min_unique_orientation_tokens=6,
                canonical_patch_fixture_key="exact-depth-1",
                canonical_patch_include_id=True,
            ),
            2: ReferenceDepthExpectation(
                expected_triangle_side_ratios=_PINWHEEL_2_1_SIDE_RATIOS,
                exact_total_cells=42,
                expected_kind_counts=(
                    (PINWHEEL_2_1_LARGE_KIND, 34),
                    (PINWHEEL_2_1_SMALL_KIND, 8),
                ),
                min_unique_orientation_tokens=10,
            ),
            3: ReferenceDepthExpectation(
                expected_triangle_side_ratios=_PINWHEEL_2_1_SIDE_RATIOS,
                exact_total_cells=178,
                expected_kind_counts=(
                    (PINWHEEL_2_1_LARGE_KIND, 144),
                    (PINWHEEL_2_1_SMALL_KIND, 34),
                ),
                min_unique_orientation_tokens=14,
                canonical_patch_fixture_key="exact-depth-3",
                canonical_patch_include_id=True,
            ),
        },
        notes=(
            "A right triangle in two sizes, which both grow by sqrt(2 + sqrt(5)) in each "
            "step. The large one then splits into four large ones and a small one at its "
            "right angle. The small one is then a large one, and stays whole. The seed is "
            "two large triangles that make a rectangle, as they also do in the middle of a "
            "larger tile.",
        ),
    ),
}
