from __future__ import annotations

from backend.simulation.aperiodic_family_manifest import (
    DART_KIND,
    KITE_KIND,
    P1_BOAT_KIND,
    P1_DIAMOND_KIND,
    P1_PENTAGON_KIND,
    P1_STAR_KIND,
    PENROSE_GEOMETRY,
    PENROSE_P1_GEOMETRY,
    PENROSE_P2_GEOMETRY,
    PENROSE_VERTEX_GEOMETRY,
    THICK_RHOMB_KIND,
    THIN_RHOMB_KIND,
)
from backend.simulation.reference_specs.types import (
    MetadataRequirement,
    ReferenceDepthExpectation,
    ReferenceFamilySpec,
)

from ._helpers import _public_cell_kinds, _reference_label

SPECS = {
    PENROSE_GEOMETRY: ReferenceFamilySpec(
        geometry=PENROSE_GEOMETRY,
        display_name=_reference_label(PENROSE_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/penrose-rhomb/",),
        root_seed_policy="de Bruijn pentagrid crop at half-extent 0.85 * phi^d",
        allowed_public_cell_kinds=_public_cell_kinds(PENROSE_GEOMETRY),
        required_metadata=(),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=5,
                required_kinds=(THICK_RHOMB_KIND,),
                required_adjacency_pairs=((THICK_RHOMB_KIND, THICK_RHOMB_KIND),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=10,
                required_kinds=(THICK_RHOMB_KIND, THIN_RHOMB_KIND),
                required_adjacency_pairs=(
                    (THICK_RHOMB_KIND, THICK_RHOMB_KIND),
                    (THICK_RHOMB_KIND, THIN_RHOMB_KIND),
                ),
            ),
            2: ReferenceDepthExpectation(exact_total_cells=24),
            3: ReferenceDepthExpectation(exact_total_cells=66),
        },
        notes=(
            "Built by the de Bruijn pentagrid construction in "
            "``backend/simulation/penrose.py`` -- mathematically equivalent to the canonical "
            "Penrose rhomb substitution at "
            "https://tilings.math.uni-bielefeld.de/substitution/penrose-rhomb/, but produced "
            "by intersecting five strip families and cropping to a square of half-extent "
            "``0.85 * phi^d``. Cells are valid thick / thin rhombs with correct Penrose "
            "matching at every depth; the depth-to-cell-count sequence (5/10/24/66 at "
            "depths 0..3) is governed by the bounding-box crop rather than by iterating the "
            "[[2,1],[1,1]] substitution from a seed.",
        ),
    ),
    PENROSE_VERTEX_GEOMETRY: ReferenceFamilySpec(
        geometry=PENROSE_VERTEX_GEOMETRY,
        display_name="Penrose Rhombs (Vertex Adjacency)",
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/penrose-rhomb/",),
        root_seed_policy=(
            "de Bruijn pentagrid crop at half-extent 0.85 * phi^d with vertex-neighbor topology"
        ),
        allowed_public_cell_kinds=_public_cell_kinds(PENROSE_GEOMETRY),
        required_metadata=(),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=5,
                required_kinds=(THICK_RHOMB_KIND,),
                required_adjacency_pairs=((THICK_RHOMB_KIND, THICK_RHOMB_KIND),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=10,
                required_kinds=(THICK_RHOMB_KIND, THIN_RHOMB_KIND),
                required_adjacency_pairs=(
                    (THICK_RHOMB_KIND, THICK_RHOMB_KIND),
                    (THICK_RHOMB_KIND, THIN_RHOMB_KIND),
                    (THIN_RHOMB_KIND, THIN_RHOMB_KIND),
                ),
            ),
            2: ReferenceDepthExpectation(exact_total_cells=24),
            3: ReferenceDepthExpectation(exact_total_cells=66),
        },
        notes=(
            "Vertex-adjacency topology variant of the canonical Penrose rhomb tiling; "
            "shares the same de Bruijn pentagrid construction as ``penrose-p3-rhombs``, "
            "with neighbour edges promoted to any pair of cells sharing a vertex.",
        ),
    ),
    PENROSE_P1_GEOMETRY: ReferenceFamilySpec(
        geometry=PENROSE_P1_GEOMETRY,
        display_name=_reference_label(PENROSE_P1_GEOMETRY),
        source_urls=(
            "https://tilings.math.uni-bielefeld.de/substitution/penrose-pentagon-boat-star/",
            "https://commons.wikimedia.org/wiki/File:Penrose_Tiling_(P1).svg",
        ),
        root_seed_policy="one star",
        allowed_public_cell_kinds=_public_cell_kinds(PENROSE_P1_GEOMETRY),
        required_metadata=(
            MetadataRequirement(kind=P1_BOAT_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=P1_DIAMOND_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=P1_PENTAGON_KIND, fields=("orientation_token",)),
            MetadataRequirement(kind=P1_STAR_KIND, fields=("orientation_token",)),
        ),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=1,
                expected_kind_counts=((P1_STAR_KIND, 1),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=11,
                expected_kind_counts=(
                    (P1_BOAT_KIND, 5),
                    (P1_PENTAGON_KIND, 5),
                    (P1_STAR_KIND, 1),
                ),
                canonical_patch_fixture_key="exact-depth-1",
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=86,
                expected_kind_counts=(
                    (P1_BOAT_KIND, 20),
                    (P1_DIAMOND_KIND, 10),
                    (P1_PENTAGON_KIND, 50),
                    (P1_STAR_KIND, 6),
                ),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=621,
                expected_kind_counts=(
                    (P1_BOAT_KIND, 100),
                    (P1_DIAMOND_KIND, 85),
                    (P1_PENTAGON_KIND, 400),
                    (P1_STAR_KIND, 36),
                ),
                canonical_patch_fixture_key="exact-depth-3",
            ),
        },
        notes=(
            "The rule is read from the encyclopedia's picture. Its published patch does not follow "
            "the matching rules over long distances, so tiles are checked against the Wikimedia "
            "drawing instead: all 241 match in place, kind, and kind of pentagon.",
        ),
    ),
    PENROSE_P2_GEOMETRY: ReferenceFamilySpec(
        geometry=PENROSE_P2_GEOMETRY,
        display_name=_reference_label(PENROSE_P2_GEOMETRY),
        source_urls=("https://tilings.math.uni-bielefeld.de/substitution/penrose-kite-dart/",),
        root_seed_policy="five kites around a corner, or five darts for odd depths",
        allowed_public_cell_kinds=_public_cell_kinds(PENROSE_P2_GEOMETRY),
        required_metadata=(),
        depth_expectations={
            0: ReferenceDepthExpectation(
                exact_total_cells=5,
                expected_kind_counts=((KITE_KIND, 5),),
                required_kinds=(KITE_KIND,),
                required_adjacency_pairs=((KITE_KIND, KITE_KIND),),
            ),
            1: ReferenceDepthExpectation(
                exact_total_cells=10,
                expected_kind_counts=((DART_KIND, 5), (KITE_KIND, 5)),
                required_kinds=(KITE_KIND, DART_KIND),
                required_adjacency_pairs=(
                    (DART_KIND, KITE_KIND),
                    (KITE_KIND, KITE_KIND),
                ),
            ),
            2: ReferenceDepthExpectation(
                exact_total_cells=45,
                expected_kind_counts=((DART_KIND, 20), (KITE_KIND, 25)),
            ),
            3: ReferenceDepthExpectation(
                exact_total_cells=75,
                expected_kind_counts=((DART_KIND, 30), (KITE_KIND, 45)),
            ),
        },
        notes=(
            "The published rule, worked out on exact halves of kites and darts. Patches of even "
            "depth grow from five kites and those of odd depth from five darts, and each contains "
            "the one before. All 6,598 tiles of the encyclopedia's own patch, read from its vector "
            "file, are in this tiling, place for place.",
        ),
    ),
}
