from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A3_EIGHT_CORNER_KIND,
    AMMANN_A3_GEOMETRY,
    AMMANN_A3_SIX_CORNER_KIND,
    AMMANN_A3_TEN_CORNER_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    AMMANN_A3_GEOMETRY: ReferenceFamilySpec(
        geometry=AMMANN_A3_GEOMETRY,
        display_name=_reference_label(AMMANN_A3_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/ammann-a3/",),
        root_seed_policy="three six-corner, one eight-corner, and one ten-corner tile that cover a square",
        allowed_public_cell_kinds=_public_cell_kinds(AMMANN_A3_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=AMMANN_A3_EIGHT_CORNER_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=AMMANN_A3_SIX_CORNER_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=AMMANN_A3_TEN_CORNER_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=5,
                expected_kind_counts=(
                    (AMMANN_A3_EIGHT_CORNER_KIND, 1),
                    (AMMANN_A3_SIX_CORNER_KIND, 3),
                    (AMMANN_A3_TEN_CORNER_KIND, 1),
                ),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=13,
                expected_kind_counts=(
                    (AMMANN_A3_EIGHT_CORNER_KIND, 3),
                    (AMMANN_A3_SIX_CORNER_KIND, 8),
                    (AMMANN_A3_TEN_CORNER_KIND, 2),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=34,
                expected_kind_counts=(
                    (AMMANN_A3_EIGHT_CORNER_KIND, 8),
                    (AMMANN_A3_SIX_CORNER_KIND, 21),
                    (AMMANN_A3_TEN_CORNER_KIND, 5),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=89,
                expected_kind_counts=(
                    (AMMANN_A3_EIGHT_CORNER_KIND, 21),
                    (AMMANN_A3_SIX_CORNER_KIND, 55),
                    (AMMANN_A3_TEN_CORNER_KIND, 13),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
            4: ReferenceDepthExpectation(
                exact_total_cells=233,
                expected_kind_counts=(
                    (AMMANN_A3_EIGHT_CORNER_KIND, 55),
                    (AMMANN_A3_SIX_CORNER_KIND, 144),
                    (AMMANN_A3_TEN_CORNER_KIND, 34),
                ),
            ),
        },
        notes=(
            "The tile counts are every second Fibonacci number, as growth by the golden ratio should "
            "give for this seed. The published "
            "patch was read tile by tile (2,045 tiles) and matches in place and kind.",
        ),
    ),
}
