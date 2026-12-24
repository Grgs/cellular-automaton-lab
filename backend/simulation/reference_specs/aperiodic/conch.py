from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    CONCH_GEOMETRY,
    CONCH_SIDES_1_2_KIND,
    CONCH_SIDES_1_3_KIND,
    CONCH_SIDES_1_4_KIND,
    CONCH_SIDES_2_3_KIND,
    CONCH_SIDES_2_4_KIND,
    CONCH_SIDES_3_4_KIND,
)
from backend.simulation.reference_specs.types import (
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    CONCH_GEOMETRY: ReferenceFamilySpec(
        geometry=CONCH_GEOMETRY,
        display_name=_reference_label(CONCH_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/conch/",),
        root_seed_policy="three tiles around one corner that stay there after every step",
        allowed_public_cell_kinds=_public_cell_kinds(CONCH_GEOMETRY),
        required_metadata=(),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=3,
                expected_kind_counts=(
                    (CONCH_SIDES_2_3_KIND, 1),
                    (CONCH_SIDES_2_4_KIND, 1),
                    (CONCH_SIDES_3_4_KIND, 1),
                ),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=10,
                expected_kind_counts=(
                    (CONCH_SIDES_1_2_KIND, 1),
                    (CONCH_SIDES_1_3_KIND, 2),
                    (CONCH_SIDES_1_4_KIND, 1),
                    (CONCH_SIDES_2_3_KIND, 3),
                    (CONCH_SIDES_2_4_KIND, 2),
                    (CONCH_SIDES_3_4_KIND, 1),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=27,
                expected_kind_counts=(
                    (CONCH_SIDES_1_2_KIND, 3),
                    (CONCH_SIDES_1_3_KIND, 5),
                    (CONCH_SIDES_1_4_KIND, 3),
                    (CONCH_SIDES_2_3_KIND, 6),
                    (CONCH_SIDES_2_4_KIND, 6),
                    (CONCH_SIDES_3_4_KIND, 4),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=73,
                expected_kind_counts=(
                    (CONCH_SIDES_1_2_KIND, 6),
                    (CONCH_SIDES_1_3_KIND, 12),
                    (CONCH_SIDES_1_4_KIND, 9),
                    (CONCH_SIDES_2_3_KIND, 16),
                    (CONCH_SIDES_2_4_KIND, 18),
                    (CONCH_SIDES_3_4_KIND, 12),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
            4: ReferenceDepthExpectation(
                exact_total_cells=201,
                expected_kind_counts=(
                    (CONCH_SIDES_1_2_KIND, 16),
                    (CONCH_SIDES_1_3_KIND, 34),
                    (CONCH_SIDES_1_4_KIND, 24),
                    (CONCH_SIDES_2_3_KIND, 46),
                    (CONCH_SIDES_2_4_KIND, 48),
                    (CONCH_SIDES_3_4_KIND, 33),
                ),
            ),
            5: ReferenceDepthExpectation(
                exact_total_cells=553,
                expected_kind_counts=(
                    (CONCH_SIDES_1_2_KIND, 46),
                    (CONCH_SIDES_1_3_KIND, 94),
                    (CONCH_SIDES_1_4_KIND, 64),
                    (CONCH_SIDES_2_3_KIND, 127),
                    (CONCH_SIDES_2_4_KIND, 131),
                    (CONCH_SIDES_3_4_KIND, 91),
                ),
            ),
        },
        notes=(
            "Each patch depth is three steps of the rule, and each step multiplies the area by about "
            "1.40. The published patch was read tile by tile (3,554 tiles) and matches in place and "
            "kind.",
        ),
    ),
}
