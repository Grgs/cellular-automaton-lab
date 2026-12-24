from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    DANZER_7_FOLD_GEOMETRY,
    DANZER_7_FOLD_SCALENE_KIND,
    DANZER_7_FOLD_SLIM_KIND,
    DANZER_7_FOLD_WIDE_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    DANZER_7_FOLD_GEOMETRY: ReferenceFamilySpec(
        geometry=DANZER_7_FOLD_GEOMETRY,
        display_name=_reference_label(DANZER_7_FOLD_GEOMETRY),
        source_urls=(
            "https://tilings.math.uni-bielefeld.de/substitution/danzers-7-fold-original/",
        ),
        root_seed_policy="fourteen slim triangles around one corner",
        allowed_public_cell_kinds=_public_cell_kinds(DANZER_7_FOLD_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=DANZER_7_FOLD_SCALENE_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=DANZER_7_FOLD_SLIM_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=DANZER_7_FOLD_WIDE_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=14,
                expected_kind_counts=((DANZER_7_FOLD_SLIM_KIND, 14),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=112,
                expected_kind_counts=(
                    (DANZER_7_FOLD_SCALENE_KIND, 42),
                    (DANZER_7_FOLD_SLIM_KIND, 56),
                    (DANZER_7_FOLD_WIDE_KIND, 14),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=854,
                expected_kind_counts=(
                    (DANZER_7_FOLD_SCALENE_KIND, 364),
                    (DANZER_7_FOLD_SLIM_KIND, 308),
                    (DANZER_7_FOLD_WIDE_KIND, 182),
                ),
                canonical_patch_fixture_key="exact-depth-2",
            ),
        },
        notes=(
            "Growing by 1 + 2*cos(pi/7) multiplies the area by about 7.85. The published patch was "
            "grouped back into grown tiles two levels deep, and every tile and hand fits the rule.",
        ),
    ),
}
