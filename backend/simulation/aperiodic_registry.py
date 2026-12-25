from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from backend.simulation.aperiodic_ammann_a2 import build_ammann_a2_patch
from backend.simulation.aperiodic_ammann_a3 import build_ammann_a3_patch
from backend.simulation.aperiodic_ammann_a4 import build_ammann_a4_patch
from backend.simulation.aperiodic_ammann_beenker import build_ammann_beenker_patch
from backend.simulation.aperiodic_binary_rhombs import build_binary_rhombs_patch
from backend.simulation.aperiodic_chair import build_chair_patch
from backend.simulation.aperiodic_conch import build_conch_patch
from backend.simulation.aperiodic_danzer_7_fold import build_danzer_7_fold_patch
from backend.simulation.aperiodic_dodecagonal_square_triangle import (
    build_dodecagonal_square_triangle_patch,
)
from backend.simulation.aperiodic_enneagonal_9_fold import build_enneagonal_9_fold_patch
from backend.simulation.aperiodic_equithirds import build_equithirds_patch
from backend.simulation.aperiodic_family_manifest import (
    AMMANN_A2_GEOMETRY,
    AMMANN_A3_GEOMETRY,
    AMMANN_A4_GEOMETRY,
    AMMANN_BEENKER_GEOMETRY,
    APERIODIC_FAMILY_MANIFEST,
    BINARY_RHOMBS_GEOMETRY,
    CHAIR_GEOMETRY,
    CONCH_GEOMETRY,
    DANZER_7_FOLD_GEOMETRY,
    DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY,
    ENNEAGONAL_9_FOLD_GEOMETRY,
    EQUITHIRDS_GEOMETRY,
    GIRIH_GEOMETRY,
    GOODMAN_STRAUSS_7_FOLD_GEOMETRY,
    HARRISS_9_FOLD_GEOMETRY,
    HAT_MONOTILE_GEOMETRY,
    HENDECAGONAL_11_FOLD_GEOMETRY,
    HEPTAGONAL_7_FOLD_GEOMETRY,
    L_TETROMINO_GEOMETRY,
    P_PENTOMINO_GEOMETRY,
    PENROSE_P1_GEOMETRY,
    PENROSE_P2_GEOMETRY,
    PINWHEEL_2_1_GEOMETRY,
    PINWHEEL_GEOMETRY,
    ROBINSON_TRIANGLES_GEOMETRY,
    SHIELD_GEOMETRY,
    SOCOLAR_12_FOLD_GEOMETRY,
    SOCOLAR_HEXAGONAL_GEOMETRY,
    SPECTRE_GEOMETRY,
    SPHINX_COMPACT_PAIR_GEOMETRY,
    SPHINX_GEOMETRY,
    SPHINX_WIDE_PAIR_GEOMETRY,
    TAYLOR_SOCOLAR_GEOMETRY,
    TRIDECAGONAL_13_FOLD_GEOMETRY,
    TUEBINGEN_TRIANGLE_GEOMETRY,
    TURTLE_MONOTILE_GEOMETRY,
    manifest_family_geometry,
)
from backend.simulation.aperiodic_girih import build_girih_patch
from backend.simulation.aperiodic_goodman_strauss_7_fold import build_goodman_strauss_7_fold_patch
from backend.simulation.aperiodic_harriss_9_fold import build_harriss_9_fold_patch
from backend.simulation.aperiodic_hat import build_hat_patch
from backend.simulation.aperiodic_hendecagonal_11_fold import build_hendecagonal_11_fold_patch
from backend.simulation.aperiodic_heptagonal_7_fold import build_heptagonal_7_fold_patch
from backend.simulation.aperiodic_l_tetromino import build_l_tetromino_patch
from backend.simulation.aperiodic_p_pentomino import build_p_pentomino_patch
from backend.simulation.aperiodic_penrose_p1 import build_penrose_p1_patch
from backend.simulation.aperiodic_penrose_p2 import build_penrose_p2_patch
from backend.simulation.aperiodic_pinwheel import build_pinwheel_patch
from backend.simulation.aperiodic_pinwheel_2_1 import build_pinwheel_2_1_patch
from backend.simulation.aperiodic_robinson_triangles import build_robinson_triangles_patch
from backend.simulation.aperiodic_shield import build_shield_patch
from backend.simulation.aperiodic_socolar_12_fold import build_socolar_12_fold_patch
from backend.simulation.aperiodic_socolar_hexagonal import build_socolar_hexagonal_patch
from backend.simulation.aperiodic_spectre import build_spectre_patch
from backend.simulation.aperiodic_sphinx import (
    build_sphinx_compact_pair_patch,
    build_sphinx_patch,
    build_sphinx_wide_pair_patch,
)
from backend.simulation.aperiodic_support import AperiodicPatch
from backend.simulation.aperiodic_taylor_socolar import build_taylor_socolar_patch
from backend.simulation.aperiodic_tridecagonal_13_fold import build_tridecagonal_13_fold_patch
from backend.simulation.aperiodic_tuebingen_triangle import build_tuebingen_triangle_patch
from backend.simulation.aperiodic_turtle import build_turtle_patch

AperiodicPatchBuilder = Callable[[int], AperiodicPatch]


@dataclass(frozen=True)
class AperiodicFamilyDefinition:
    geometry_key: str
    builder_kind: str
    build_patch: AperiodicPatchBuilder


_APERIODIC_PATCH_BUILDERS: dict[str, AperiodicPatchBuilder] = {
    PENROSE_P1_GEOMETRY: build_penrose_p1_patch,
    PENROSE_P2_GEOMETRY: build_penrose_p2_patch,
    AMMANN_BEENKER_GEOMETRY: build_ammann_beenker_patch,
    SPECTRE_GEOMETRY: build_spectre_patch,
    TAYLOR_SOCOLAR_GEOMETRY: build_taylor_socolar_patch,
    SPHINX_GEOMETRY: build_sphinx_patch,
    SPHINX_COMPACT_PAIR_GEOMETRY: build_sphinx_compact_pair_patch,
    SPHINX_WIDE_PAIR_GEOMETRY: build_sphinx_wide_pair_patch,
    HAT_MONOTILE_GEOMETRY: build_hat_patch,
    TURTLE_MONOTILE_GEOMETRY: build_turtle_patch,
    L_TETROMINO_GEOMETRY: build_l_tetromino_patch,
    P_PENTOMINO_GEOMETRY: build_p_pentomino_patch,
    CHAIR_GEOMETRY: build_chair_patch,
    ROBINSON_TRIANGLES_GEOMETRY: build_robinson_triangles_patch,
    TUEBINGEN_TRIANGLE_GEOMETRY: build_tuebingen_triangle_patch,
    DODECAGONAL_SQUARE_TRIANGLE_GEOMETRY: build_dodecagonal_square_triangle_patch,
    SHIELD_GEOMETRY: build_shield_patch,
    PINWHEEL_GEOMETRY: build_pinwheel_patch,
    PINWHEEL_2_1_GEOMETRY: build_pinwheel_2_1_patch,
    SOCOLAR_12_FOLD_GEOMETRY: build_socolar_12_fold_patch,
    ENNEAGONAL_9_FOLD_GEOMETRY: build_enneagonal_9_fold_patch,
    HEPTAGONAL_7_FOLD_GEOMETRY: build_heptagonal_7_fold_patch,
    HENDECAGONAL_11_FOLD_GEOMETRY: build_hendecagonal_11_fold_patch,
    TRIDECAGONAL_13_FOLD_GEOMETRY: build_tridecagonal_13_fold_patch,
    SOCOLAR_HEXAGONAL_GEOMETRY: build_socolar_hexagonal_patch,
    EQUITHIRDS_GEOMETRY: build_equithirds_patch,
    AMMANN_A3_GEOMETRY: build_ammann_a3_patch,
    AMMANN_A4_GEOMETRY: build_ammann_a4_patch,
    CONCH_GEOMETRY: build_conch_patch,
    DANZER_7_FOLD_GEOMETRY: build_danzer_7_fold_patch,
    GIRIH_GEOMETRY: build_girih_patch,
    GOODMAN_STRAUSS_7_FOLD_GEOMETRY: build_goodman_strauss_7_fold_patch,
    HARRISS_9_FOLD_GEOMETRY: build_harriss_9_fold_patch,
    AMMANN_A2_GEOMETRY: build_ammann_a2_patch,
    BINARY_RHOMBS_GEOMETRY: build_binary_rhombs_patch,
}

_APERIODIC_FAMILIES: dict[str, AperiodicFamilyDefinition] = {
    geometry: AperiodicFamilyDefinition(
        geometry_key=geometry,
        builder_kind=APERIODIC_FAMILY_MANIFEST[manifest_family_geometry(geometry)].builder_kind,
        build_patch=build_patch,
    )
    for geometry, build_patch in _APERIODIC_PATCH_BUILDERS.items()
}


def build_registered_aperiodic_patch(geometry: str, patch_depth: int) -> AperiodicPatch:
    try:
        family = _APERIODIC_FAMILIES[geometry]
    except KeyError as error:
        raise ValueError(f"Unsupported aperiodic geometry '{geometry}'.") from error
    return family.build_patch(int(patch_depth))
