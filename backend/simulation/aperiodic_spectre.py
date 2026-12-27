from __future__ import annotations

import math
from dataclasses import dataclass
from functools import cache

from backend.simulation.aperiodic_family_manifest import SPECTRE_KIND
from backend.simulation.aperiodic_split_loop import (
    Placed,
    Shape,
    SplitRule,
    Steps,
    add,
    mirror,
    subtract,
    turn,
    walk,
)
from backend.simulation.aperiodic_substitution import (
    SubstitutionChild,
    SubstitutionLeafTemplate,
    build_substitution_patch,
)
from backend.simulation.aperiodic_support import (
    AFFINE_IDENTITY,
    AFFINE_REFLECT_X,
    Affine,
    AperiodicPatch,
    Vec,
    affine_apply,
    affine_multiply,
    affine_orientation_token,
    rotation,
    translation,
    translation_to,
)


@dataclass(frozen=True)
class _SpectreTemplate:
    quad: tuple[Vec, Vec, Vec, Vec]
    children: tuple[tuple[str, Affine], ...]


_SPECTRE_LABELS = (
    "Gamma",
    "Delta",
    "Theta",
    "Lambda",
    "Xi",
    "Pi",
    "Sigma",
    "Phi",
    "Psi",
)
_SPECTRE_ROOT_LABEL = "Delta"
_SPECTRE_BASE_VERTICES = (
    Vec(0.0, 0.0),
    Vec(1.0, 0.0),
    Vec(1.5, -0.8660254037844386),
    Vec(2.366025403784439, -0.36602540378443865),
    Vec(2.366025403784439, 0.6339745962155614),
    Vec(3.366025403784439, 0.6339745962155614),
    Vec(3.866025403784439, 1.5),
    Vec(3.0, 2.0),
    Vec(2.133974596215561, 1.5),
    Vec(1.6339745962155614, 2.3660254037844393),
    Vec(0.6339745962155614, 2.3660254037844393),
    Vec(-0.3660254037844386, 2.3660254037844393),
    Vec(-0.866025403784439, 1.5),
    Vec(0.0, 1.0),
)
_SPECTRE_BASE_QUAD = (
    _SPECTRE_BASE_VERTICES[3],
    _SPECTRE_BASE_VERTICES[5],
    _SPECTRE_BASE_VERTICES[7],
    _SPECTRE_BASE_VERTICES[11],
)
_SPECTRE_GAMMA_SECONDARY_TRANSFORM = affine_multiply(
    translation(_SPECTRE_BASE_VERTICES[8].x, _SPECTRE_BASE_VERTICES[8].y),
    rotation(math.pi / 6),
)
_SPECTRE_SUBSTITUTION_RULES: dict[str, tuple[str | None, ...]] = {
    "Gamma": ("Pi", "Delta", None, "Theta", "Sigma", "Xi", "Phi", "Gamma"),
    "Delta": ("Xi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Phi", "Gamma"),
    "Theta": ("Psi", "Delta", "Pi", "Phi", "Sigma", "Pi", "Phi", "Gamma"),
    "Lambda": ("Psi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Phi", "Gamma"),
    "Xi": ("Psi", "Delta", "Pi", "Phi", "Sigma", "Psi", "Phi", "Gamma"),
    "Pi": ("Psi", "Delta", "Xi", "Phi", "Sigma", "Psi", "Phi", "Gamma"),
    "Sigma": ("Xi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Lambda", "Gamma"),
    "Phi": ("Psi", "Delta", "Psi", "Phi", "Sigma", "Pi", "Phi", "Gamma"),
    "Psi": ("Psi", "Delta", "Psi", "Phi", "Sigma", "Psi", "Phi", "Gamma"),
}

# How each piece of a large tile follows on the one before: how far it turns, in degrees,
# and which corner of it lies on which corner of the other.
_SPECTRE_TRANSITIONS = (
    (60, 3, 1),
    (0, 2, 0),
    (60, 3, 1),
    (60, 3, 1),
    (0, 2, 0),
    (60, 3, 1),
    (-120, 3, 3),
)


def _build_spectre_supertile_child_transforms(
    quad: tuple[Vec, Vec, Vec, Vec],
) -> tuple[Affine, ...]:
    transforms: list[Affine] = [AFFINE_IDENTITY]
    total_angle = 0.0
    rotation_transform = AFFINE_IDENTITY
    transformed_quad = list(quad)
    for angle, from_index, to_index in _SPECTRE_TRANSITIONS:
        total_angle += angle
        if angle != 0:
            rotation_transform = rotation(math.radians(total_angle))
            transformed_quad = [affine_apply(rotation_transform, point) for point in quad]
        translation_transform = translation_to(
            transformed_quad[to_index],
            affine_apply(transforms[-1], quad[from_index]),
        )
        transforms.append(affine_multiply(translation_transform, rotation_transform))
    return tuple(affine_multiply(AFFINE_REFLECT_X, transform) for transform in transforms)


_SPECTRE_BASE_TEMPLATES = {
    label: _SpectreTemplate(
        quad=_SPECTRE_BASE_QUAD,
        children=(
            (label, AFFINE_IDENTITY),
            (label, _SPECTRE_GAMMA_SECONDARY_TRANSFORM),
        )
        if label == "Gamma"
        else ((label, AFFINE_IDENTITY),),
    )
    for label in _SPECTRE_LABELS
}


def _spectre_supertile_quad(
    quad: tuple[Vec, Vec, Vec, Vec],
    child_transforms: tuple[Affine, ...],
) -> tuple[Vec, Vec, Vec, Vec]:
    return (
        affine_apply(child_transforms[6], quad[2]),
        affine_apply(child_transforms[5], quad[1]),
        affine_apply(child_transforms[3], quad[2]),
        affine_apply(child_transforms[0], quad[1]),
    )


@cache
def _spectre_template_for_depth(label: str, depth: int) -> _SpectreTemplate:
    if depth <= 0:
        return _SPECTRE_BASE_TEMPLATES[label]

    prior_delta = _spectre_template_for_depth(_SPECTRE_ROOT_LABEL, depth - 1)
    child_transforms = _build_spectre_supertile_child_transforms(prior_delta.quad)
    return _SpectreTemplate(
        quad=_spectre_supertile_quad(prior_delta.quad, child_transforms),
        children=tuple(
            (child_label, child_transforms[index])
            for index, child_label in enumerate(_SPECTRE_SUBSTITUTION_RULES[label])
            if child_label is not None
        ),
    )


# From here on, places are steps along the sides of tiles, at multiples of 30 degrees.
_TURNS = 12
_SIDE_DIRECTIONS = (0, 10, 1, 3, 0, 2, 5, 7, 4, 6, 6, 8, 11, 9)
_CORNERS = walk(_SIDE_DIRECTIONS, _TURNS)


def _put(point: Steps, tile: Placed) -> Steps:
    laid = mirror(point, _TURNS) if tile.mirrored else point
    return add(tile.place, turn(laid, tile.turned, _TURNS))


@cache
def _quad_and_places(depth: int) -> tuple[tuple[Steps, ...], tuple[Placed, ...]]:
    """Return the four corners that large tiles of a depth meet at, and where pieces lie."""
    if depth == 0:
        return tuple(_CORNERS[at] for at in (3, 5, 7, 11)), ()
    quad, _ = _quad_and_places(depth - 1)
    places = [Placed("", 0, (0, 0, 0, 0))]
    for angle, from_index, to_index in _SPECTRE_TRANSITIONS:
        turned = places[-1].turned + angle // 30
        end = _put(quad[from_index], places[-1])
        places.append(Placed("", turned, subtract(end, turn(quad[to_index], turned, _TURNS))))
    # Each step mirrors left to right, which is top to bottom and half a turn.
    mirrored = tuple(
        Placed("", (6 - at.turned) % _TURNS, turn(mirror(at.place, _TURNS), 6, _TURNS), True)
        for at in places
    )
    corners = ((6, 2), (5, 1), (3, 2), (0, 1))
    return tuple(_put(quad[at], mirrored[piece]) for piece, at in corners), mirrored


def _placed_pieces(label: str, depth: int) -> list[Placed]:
    _, places = _quad_and_places(depth)
    return [
        place._replace(label=piece)
        for piece, place in zip(_SPECTRE_SUBSTITUTION_RULES[label], places, strict=True)
        if piece is not None
    ]


def _pieces_after_two_steps(label: str, times_grown: int = 0) -> tuple[Placed, ...]:
    """Return the pieces of the pieces, which are not mirrored.

    Larger tiles are not scaled copies of smaller ones. Three points say where a piece
    lies in a tile of any size: its places in those that split fully in 2, 4, and 6 steps,
    or in as many more as the tile has grown.
    """
    by_size = [
        [
            Placed(
                small.label,
                (large.turned - small.turned) % _TURNS,
                _put(small.place, large),
            )
            for large in _placed_pieces(label, depth)
            for small in _placed_pieces(large.label, depth - 1)
        ]
        for depth in (2 * times_grown + more for more in (2, 4, 6))
    ]
    return tuple(
        same[0]._replace(place=tuple(step for piece in same for step in piece.place))
        for same in zip(*by_size, strict=True)
    )


def _seed(depth: int) -> tuple[Placed, int]:
    """Return the large tile of a board, or the next larger one where steps are left over."""
    nowhere = (0,) * 12
    if depth % 2 == 0:
        return Placed(_SPECTRE_ROOT_LABEL, 0, nowhere), depth // 2
    # The board, mirrored, is the second piece of that one.
    piece = _placed_pieces(_SPECTRE_ROOT_LABEL, depth + 1)[1]
    turned = (6 - piece.turned) % _TURNS
    place = subtract(nowhere[:4], turn(piece.place, turned, _TURNS))
    return Placed(_SPECTRE_ROOT_LABEL, turned, (*place, *nowhere[4:])), (depth + 1) // 2


# Two steps make one split. The second piece of a Delta is a Delta, and so is its second.
SPLITS = SplitRule(
    turns=_TURNS,
    growth=((1, 0, 0, 0), (-9, 0, 0, 0), (9, 0, 0, 0)),
    pieces={label: _pieces_after_two_steps(label) for label in _SPECTRE_LABELS},
    shapes={
        label: (
            Shape("spectre", SPECTRE_KIND, _CORNERS),
            *(
                [
                    Shape(
                        "spectre:second",
                        SPECTRE_KIND,
                        tuple(add(_CORNERS[8], turn(at, 1, _TURNS)) for at in _CORNERS),
                    )
                ]
                if label == "Gamma"
                else []
            ),
        )
        for label in _SPECTRE_LABELS
    },
    loop=(9,),
    seed=_seed,
    # After an odd number of steps the board is the other way around, left to right.
    frame=lambda depth: (-1, True) if depth % 2 else (1, False),
)


def _spectre_expand_children(node: SubstitutionChild, depth: int) -> tuple[SubstitutionChild, ...]:
    return tuple(
        SubstitutionChild(child_label, child_transform)
        for child_label, child_transform in _spectre_template_for_depth(node.label, depth).children
    )


def _spectre_leaf_templates(node: SubstitutionChild) -> tuple[SubstitutionLeafTemplate, ...]:
    # Spectre tiles are placed without reflection (the einstein-vampire is
    # achiral by design), so chirality is uniform and can't distinguish cells.
    # Orientation is the meaningful axis: the substitution composes rotations
    # in 30° increments through arbitrary depths, so cells fan out across the
    # full circle. Snapping to 30° collapses floating-point drift into a
    # bounded set of orientation tokens that the family-dead palette can
    # colour.
    return tuple(
        SubstitutionLeafTemplate(
            kind=SPECTRE_KIND,
            id_prefix="spectre",
            vertices=_SPECTRE_BASE_VERTICES,
            transform=child_transform,
            orientation_token=affine_orientation_token(
                affine_multiply(node.transform, child_transform),
                angle_step_degrees=30.0,
            ),
        )
        for _, child_transform in _SPECTRE_BASE_TEMPLATES[node.label].children
    )


def build_spectre_patch(patch_depth: int) -> AperiodicPatch:
    return build_substitution_patch(
        patch_depth,
        root_items=(SubstitutionChild(_SPECTRE_ROOT_LABEL, AFFINE_IDENTITY),),
        expand_children=_spectre_expand_children,
        leaf_templates_for_label=_spectre_leaf_templates,
    )
