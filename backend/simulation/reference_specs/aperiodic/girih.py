from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    GIRIH_BOWTIE_KIND,
    GIRIH_DECAGON_KIND,
    GIRIH_GEOMETRY,
    GIRIH_HEXAGON_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    GIRIH_GEOMETRY: ReferenceFamilySpec(
        geometry=GIRIH_GEOMETRY,
        display_name=_reference_label(GIRIH_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/bowtie-hexagon-10gon-1/",),
        root_seed_policy="one decagon",
        allowed_public_cell_kinds=_public_cell_kinds(GIRIH_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=GIRIH_BOWTIE_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=GIRIH_DECAGON_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=GIRIH_HEXAGON_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=1,
                expected_kind_counts=((GIRIH_DECAGON_KIND, 1),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=11,
                expected_kind_counts=(
                    (GIRIH_BOWTIE_KIND, 5),
                    (GIRIH_DECAGON_KIND, 6),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=91,
                expected_kind_counts=(
                    (GIRIH_BOWTIE_KIND, 40),
                    (GIRIH_DECAGON_KIND, 36),
                    (GIRIH_HEXAGON_KIND, 15),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=671,
                expected_kind_counts=(
                    (GIRIH_BOWTIE_KIND, 290),
                    (GIRIH_DECAGON_KIND, 231),
                    (GIRIH_HEXAGON_KIND, 150),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
        },
        notes=(
            "Growing by the golden ratio squared multiplies the area by about 6.85. The published patch "
            "was read tile by tile (445 tiles) and matches in place and kind.",
        ),
    ),
}
