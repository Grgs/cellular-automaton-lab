from __future__ import annotations

from backend.simulation.reference_specs.types import ReferenceFamilySpec

from . import (
    ammann_a3,
    ammann_beenker,
    chair,
    dodecagonal_square_triangle,
    enneagonal_9_fold,
    equithirds,
    hat_monotile,
    hendecagonal_11_fold,
    heptagonal_7_fold,
    l_tetromino,
    p_pentomino,
    penrose,
    pinwheel,
    pinwheel_2_1,
    robinson_triangles,
    shield,
    socolar_12_fold,
    socolar_hexagonal,
    spectre,
    sphinx,
    taylor_socolar,
    tridecagonal_13_fold,
    tuebingen_triangle,
    turtle_monotile,
)

APERIODIC_REFERENCE_FAMILY_SPECS: dict[str, ReferenceFamilySpec] = {
    **penrose.SPECS,
    **ammann_beenker.SPECS,
    **spectre.SPECS,
    **taylor_socolar.SPECS,
    **sphinx.SPECS,
    **chair.SPECS,
    **l_tetromino.SPECS,
    **p_pentomino.SPECS,
    **robinson_triangles.SPECS,
    **hat_monotile.SPECS,
    **turtle_monotile.SPECS,
    **tuebingen_triangle.SPECS,
    **dodecagonal_square_triangle.SPECS,
    **shield.SPECS,
    **pinwheel.SPECS,
    **pinwheel_2_1.SPECS,
    **socolar_12_fold.SPECS,
    **enneagonal_9_fold.SPECS,
    **heptagonal_7_fold.SPECS,
    **hendecagonal_11_fold.SPECS,
    **tridecagonal_13_fold.SPECS,
    **socolar_hexagonal.SPECS,
    **equithirds.SPECS,
    **ammann_a3.SPECS,
}

__all__ = ["APERIODIC_REFERENCE_FAMILY_SPECS"]
