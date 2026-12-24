from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A4_EIGHT_CORNER_KIND,
    AMMANN_A4_GEOMETRY,
    AMMANN_A4_SIX_CORNER_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    AMMANN_A4_GEOMETRY: ReferenceFamilySpec(
        geometry=AMMANN_A4_GEOMETRY,
        display_name=_reference_label(AMMANN_A4_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/ammann-a4/",),
        root_seed_policy="four eight-corner tiles around one corner",
        allowed_public_cell_kinds=_public_cell_kinds(AMMANN_A4_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=AMMANN_A4_EIGHT_CORNER_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=AMMANN_A4_SIX_CORNER_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=4,
                expected_kind_counts=((AMMANN_A4_EIGHT_CORNER_KIND, 4),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=28,
                expected_kind_counts=(
                    (AMMANN_A4_EIGHT_CORNER_KIND, 12),
                    (AMMANN_A4_SIX_CORNER_KIND, 16),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=164,
                expected_kind_counts=(
                    (AMMANN_A4_EIGHT_CORNER_KIND, 68),
                    (AMMANN_A4_SIX_CORNER_KIND, 96),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=956,
                expected_kind_counts=(
                    (AMMANN_A4_EIGHT_CORNER_KIND, 396),
                    (AMMANN_A4_SIX_CORNER_KIND, 560),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
        },
        notes=(
            "Growing by 1 + sqrt(2) multiplies the number of tiles by about 5.83. The published "
            "patch was read tile by tile (4,624 tiles) and matches in place and kind.",
        ),
    ),
}
