from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    BINARY_RHOMBS_GEOMETRY,
    BINARY_RHOMBS_THIN_KIND,
    BINARY_RHOMBS_WIDE_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    BINARY_RHOMBS_GEOMETRY: ReferenceFamilySpec(
        geometry=BINARY_RHOMBS_GEOMETRY,
        display_name=_reference_label(BINARY_RHOMBS_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/binary/",),
        root_seed_policy="five wide rhombs around one corner that stay there after every step",
        allowed_public_cell_kinds=_public_cell_kinds(BINARY_RHOMBS_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=BINARY_RHOMBS_THIN_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=BINARY_RHOMBS_WIDE_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=5,
                expected_kind_counts=((BINARY_RHOMBS_WIDE_KIND, 5),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=20,
                expected_kind_counts=(
                    (BINARY_RHOMBS_THIN_KIND, 5),
                    (BINARY_RHOMBS_WIDE_KIND, 15),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=75,
                expected_kind_counts=(
                    (BINARY_RHOMBS_THIN_KIND, 25),
                    (BINARY_RHOMBS_WIDE_KIND, 50),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=275,
                expected_kind_counts=(
                    (BINARY_RHOMBS_THIN_KIND, 100),
                    (BINARY_RHOMBS_WIDE_KIND, 175),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
            4: ReferenceDepthExpectation(
                exact_total_cells=1000,
                expected_kind_counts=(
                    (BINARY_RHOMBS_THIN_KIND, 375),
                    (BINARY_RHOMBS_WIDE_KIND, 625),
                ),
            ),
        },
        notes=(
            "Every step multiplies the area by about 3.62. The published patch was read tile by "
            "tile (10,158 tiles). Undoing the growth five times explained every surrounded tile "
            "at every step.",
        ),
    ),
}
