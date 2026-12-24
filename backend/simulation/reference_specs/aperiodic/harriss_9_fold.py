from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    HARRISS_9_FOLD_GEOMETRY,
    HARRISS_9_FOLD_MEDIUM_KIND,
    HARRISS_9_FOLD_NARROW_KIND,
    HARRISS_9_FOLD_THIN_KIND,
    HARRISS_9_FOLD_WIDE_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    HARRISS_9_FOLD_GEOMETRY: ReferenceFamilySpec(
        geometry=HARRISS_9_FOLD_GEOMETRY,
        display_name=_reference_label(HARRISS_9_FOLD_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/harrisss-9-fold-rhomb/",),
        root_seed_policy="four rhombs around one corner that stay there after every step",
        allowed_public_cell_kinds=_public_cell_kinds(HARRISS_9_FOLD_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=HARRISS_9_FOLD_MEDIUM_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=HARRISS_9_FOLD_NARROW_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=HARRISS_9_FOLD_THIN_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=HARRISS_9_FOLD_WIDE_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=4,
                expected_kind_counts=(
                    (HARRISS_9_FOLD_MEDIUM_KIND, 1),
                    (HARRISS_9_FOLD_WIDE_KIND, 3),
                ),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=64,
                expected_kind_counts=(
                    (HARRISS_9_FOLD_MEDIUM_KIND, 21),
                    (HARRISS_9_FOLD_NARROW_KIND, 7),
                    (HARRISS_9_FOLD_THIN_KIND, 1),
                    (HARRISS_9_FOLD_WIDE_KIND, 35),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=1011,
                expected_kind_counts=(
                    (HARRISS_9_FOLD_MEDIUM_KIND, 330),
                    (HARRISS_9_FOLD_NARROW_KIND, 165),
                    (HARRISS_9_FOLD_THIN_KIND, 54),
                    (HARRISS_9_FOLD_WIDE_KIND, 462),
                ),
                canonical_patch_fixture_key="exact-depth-2",
            ),
        },
        notes=(
            "Every step multiplies the area by about 15.05. The published patch was grouped back into "
            "grown rhombs, and every tile away from its edge belongs to exactly one.",
        ),
    ),
}
