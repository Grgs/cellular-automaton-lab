from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A2_GEOMETRY,
    AMMANN_A2_LARGE_KIND,
    AMMANN_A2_SMALL_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    AMMANN_A2_GEOMETRY: ReferenceFamilySpec(
        geometry=AMMANN_A2_GEOMETRY,
        display_name=_reference_label(AMMANN_A2_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/ammann-chair/",),
        root_seed_policy="four small tiles around one corner that are there again at every depth",
        allowed_public_cell_kinds=_public_cell_kinds(AMMANN_A2_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=AMMANN_A2_LARGE_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=AMMANN_A2_SMALL_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=4,
                expected_kind_counts=((AMMANN_A2_SMALL_KIND, 4),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=12,
                expected_kind_counts=(
                    (AMMANN_A2_LARGE_KIND, 8),
                    (AMMANN_A2_SMALL_KIND, 4),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=52,
                expected_kind_counts=(
                    (AMMANN_A2_LARGE_KIND, 32),
                    (AMMANN_A2_SMALL_KIND, 20),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=220,
                expected_kind_counts=(
                    (AMMANN_A2_LARGE_KIND, 136),
                    (AMMANN_A2_SMALL_KIND, 84),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
            4: ReferenceDepthExpectation(
                exact_total_cells=932,
                expected_kind_counts=(
                    (AMMANN_A2_LARGE_KIND, 576),
                    (AMMANN_A2_SMALL_KIND, 356),
                ),
            ),
        },
        notes=(
            "One depth is three steps, each growing the area by the golden ratio. The published "
            "patch was read tile by tile (7,976 tiles). Undoing the growth 12 times explained every "
            "tile away from the edge at every step.",
        ),
    ),
}
