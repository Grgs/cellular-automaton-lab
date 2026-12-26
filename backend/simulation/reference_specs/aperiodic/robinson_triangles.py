from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    ROBINSON_THICK_KIND,
    ROBINSON_THIN_KIND,
    ROBINSON_TRIANGLES_GEOMETRY,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    ROBINSON_TRIANGLES_GEOMETRY: ReferenceFamilySpec(
        geometry=ROBINSON_TRIANGLES_GEOMETRY,
        display_name=_reference_label(ROBINSON_TRIANGLES_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/robinson-triangle/",),
        root_seed_policy="ten thick triangles that make a star of five rhombs",
        allowed_public_cell_kinds=_public_cell_kinds(ROBINSON_TRIANGLES_GEOMETRY),
        required_metadata=(
            MetadataRequirement(
                kind=ROBINSON_THICK_KIND,
                fields=("tile_family", "orientation_token", "chirality_token"),
            ),
            MetadataRequirement(
                kind=ROBINSON_THIN_KIND,
                fields=("tile_family", "orientation_token", "chirality_token"),
            ),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=10,
                expected_kind_counts=((ROBINSON_THICK_KIND, 10),),
                required_kinds=(ROBINSON_THICK_KIND,),
                required_adjacency_pairs=((ROBINSON_THICK_KIND, ROBINSON_THICK_KIND),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=30,
                expected_kind_counts=(
                    (ROBINSON_THICK_KIND, 20),
                    (ROBINSON_THIN_KIND, 10),
                ),
                required_kinds=(ROBINSON_THICK_KIND, ROBINSON_THIN_KIND),
                required_adjacency_pairs=(
                    (ROBINSON_THICK_KIND, ROBINSON_THICK_KIND),
                    (ROBINSON_THICK_KIND, ROBINSON_THIN_KIND),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=80,
                expected_kind_counts=(
                    (ROBINSON_THICK_KIND, 50),
                    (ROBINSON_THIN_KIND, 30),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=210,
                expected_kind_counts=(
                    (ROBINSON_THICK_KIND, 130),
                    (ROBINSON_THIN_KIND, 80),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
        },
        notes=(
            "The published rule, worked out on exact corners: thick triangles are halves of thick "
            "rhombs and thin ones of thin rhombs. All 6,250 whole triangles of the encyclopedia's "
            "own patch, read from its picture, are in this tiling, place for place and hand for "
            "hand.",
        ),
    ),
}
