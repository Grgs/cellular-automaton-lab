from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    GOODMAN_STRAUSS_7_FOLD_GEOMETRY,
    GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND,
    GOODMAN_STRAUSS_7_FOLD_THIN_KIND,
    GOODMAN_STRAUSS_7_FOLD_WIDE_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    GOODMAN_STRAUSS_7_FOLD_GEOMETRY: ReferenceFamilySpec(
        geometry=GOODMAN_STRAUSS_7_FOLD_GEOMETRY,
        display_name=_reference_label(GOODMAN_STRAUSS_7_FOLD_GEOMETRY),
        source_urls=(
            "https://tilings.math.uni-bielefeld.de/substitution/goodman-strauss-7-fold-rhomb/",
        ),
        root_seed_policy="four rhombs around one corner that stay there after every step",
        allowed_public_cell_kinds=_public_cell_kinds(GOODMAN_STRAUSS_7_FOLD_GEOMETRY),
        required_metadata=(
            MetadataRequirement(
                kind=GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND, fields=("orientation_token",)
            ),
            MetadataRequirement(
                kind=GOODMAN_STRAUSS_7_FOLD_THIN_KIND, fields=("orientation_token",)
            ),
            MetadataRequirement(
                kind=GOODMAN_STRAUSS_7_FOLD_WIDE_KIND, fields=("orientation_token",)
            ),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=4,
                expected_kind_counts=(
                    (GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND, 1),
                    (GOODMAN_STRAUSS_7_FOLD_WIDE_KIND, 3),
                ),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=63,
                expected_kind_counts=(
                    (GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND, 21),
                    (GOODMAN_STRAUSS_7_FOLD_THIN_KIND, 7),
                    (GOODMAN_STRAUSS_7_FOLD_WIDE_KIND, 35),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=945,
                expected_kind_counts=(
                    (GOODMAN_STRAUSS_7_FOLD_MEDIUM_KIND, 329),
                    (GOODMAN_STRAUSS_7_FOLD_THIN_KIND, 154),
                    (GOODMAN_STRAUSS_7_FOLD_WIDE_KIND, 462),
                ),
                canonical_patch_fixture_key="exact-depth-2",
            ),
        },
        notes=(
            "Every step multiplies the area by about 14.45. The published patch was grouped back into "
            "grown rhombs, and every tile away from its edge belongs to exactly one.",
        ),
    ),
}
