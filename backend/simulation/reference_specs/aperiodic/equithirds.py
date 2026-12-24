from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    EQUITHIRDS_EQUILATERAL_KIND,
    EQUITHIRDS_GEOMETRY,
    EQUITHIRDS_OBTUSE_KIND,
)
from backend.simulation.reference_specs.types import (
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    EQUITHIRDS_GEOMETRY: ReferenceFamilySpec(
        geometry=EQUITHIRDS_GEOMETRY,
        display_name=_reference_label(EQUITHIRDS_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/equithirds/",),
        root_seed_policy="star of twelve obtuse triangles around one corner",
        allowed_public_cell_kinds=_public_cell_kinds(EQUITHIRDS_GEOMETRY),
        required_metadata=(),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=12,
                expected_kind_counts=((EQUITHIRDS_OBTUSE_KIND, 12),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=36,
                expected_kind_counts=(
                    (EQUITHIRDS_EQUILATERAL_KIND, 12),
                    (EQUITHIRDS_OBTUSE_KIND, 24),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=108,
                expected_kind_counts=(
                    (EQUITHIRDS_EQUILATERAL_KIND, 24),
                    (EQUITHIRDS_OBTUSE_KIND, 84),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=324,
                expected_kind_counts=(
                    (EQUITHIRDS_EQUILATERAL_KIND, 84),
                    (EQUITHIRDS_OBTUSE_KIND, 240),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
            4: ReferenceDepthExpectation(
                exact_total_cells=972,
                expected_kind_counts=(
                    (EQUITHIRDS_EQUILATERAL_KIND, 240),
                    (EQUITHIRDS_OBTUSE_KIND, 732),
                ),
            ),
        },
        notes=(
            "The equilateral triangle becomes three obtuse ones and the obtuse one becomes two obtuse "
            "and one equilateral after growing by sqrt(3), so every step has three times as many tiles. "
            "The published patch was read tile by tile (5,260 tiles) and matches in place and kind.",
        ),
    ),
}
