import unittest
from pathlib import Path

from backend.simulation.literature_reference_specs import REFERENCE_FAMILY_SPECS
from backend.simulation.periodic_face_tilings import PERIODIC_FACE_TILING_GEOMETRIES
from backend.simulation.periodic_neighbor_maps import (
    HEX_GRID_KEY,
    MapKey,
    installed_neighbor_key,
    installed_neighbor_map,
    installed_with_key,
)
from tools.neighbor_patterns import describe_sketch, sketch_neighbor_map
from tools.sketch_tiling import SketchInput, load_sketch

SKETCHES = Path(__file__).resolve().parents[2] / "tools" / "sketch_examples"

# Every group of installed tilings that a rule counting neighbors cannot tell apart.
# A new tiling lands here only on purpose: its shapes are the only thing it adds.
SAME_NEIGHBORS = {
    frozenset({"archimedean-4-8-8", "pythagorean"}),
    frozenset({"cairo-pentagonal", "basketweave", "pentagon-crosses", "type-8-pentagonal"}),
    frozenset({"house-pentagonal", "prismatic-pentagonal", "type-6-pentagonal"}),
    frozenset({"type-7-pentagonal", "type-9-pentagonal"}),
    # The hexagon grid's neighbors, too.
    frozenset({"type-3-pentagonal", "type-12-pentagonal"}),
}


def _brick_sketch(offset: float, *, tall: float = 1.0) -> SketchInput:
    return SketchInput(
        faces=({"slot": "a", "kind": "brick", "vertices": ((0, 0), (2, 0), (2, tall), (0, tall))},),
        cell_width=2.0,
        cell_height=tall,
        row_offset_x=offset,
        neighbor_mode="segment-overlap",
    )


class PeriodicNeighborMapTests(unittest.TestCase):
    def test_only_the_known_tilings_share_their_neighbors(self) -> None:
        groups: dict[MapKey, set[str]] = {}
        for geometry in PERIODIC_FACE_TILING_GEOMETRIES:
            groups.setdefault(installed_neighbor_key(geometry), set()).add(geometry)

        self.assertEqual(
            {frozenset(members) for members in groups.values() if len(members) > 1},
            SAME_NEIGHBORS,
        )

    def test_the_dual_of_a_dual_is_the_tiling(self) -> None:
        for geometry in PERIODIC_FACE_TILING_GEOMETRIES:
            with self.subTest(geometry=geometry):
                tiling = installed_neighbor_map(geometry)
                self.assertEqual(tiling.dual().dual().key(), tiling.key())
                self.assertEqual(tiling.mirrored().key(), tiling.key())

    def test_every_dual_in_the_catalog_is_declared(self) -> None:
        """A tiling whose dual is installed names it, unless a twin of its own already does."""
        for geometry in PERIODIC_FACE_TILING_GEOMETRIES:
            duals = installed_with_key(installed_neighbor_map(geometry).dual().key())
            if not duals or duals == ("hex",):
                continue
            with self.subTest(geometry=geometry):
                declared = {
                    descriptor.expected_dual_geometry
                    for twin in installed_with_key(installed_neighbor_key(geometry))
                    if (descriptor := REFERENCE_FAMILY_SPECS[twin].periodic_descriptor)
                }
                self.assertTrue(declared & set(duals))

    def test_equal_counts_at_every_distance_are_not_enough(self) -> None:
        """The duals of #3 and #8 match in counts to any distance checked, yet differ."""
        third = installed_neighbor_map("uniform-2-3-44-33344").dual()
        eighth = installed_neighbor_map("uniform-2-8-3464-33344").dual()

        self.assertEqual(set(third.neighbor_counts()), set(eighth.neighbor_counts()))
        self.assertNotEqual(third.key(), eighth.key())

    def test_offset_bricks_have_the_neighbors_of_hexagons(self) -> None:
        self.assertEqual(sketch_neighbor_map(_brick_sketch(1.0)).key(), HEX_GRID_KEY)
        self.assertEqual(sketch_neighbor_map(_brick_sketch(0.5, tall=3.0)).key(), HEX_GRID_KEY)
        self.assertNotEqual(sketch_neighbor_map(_brick_sketch(0.0)).key(), HEX_GRID_KEY)
        self.assertEqual(
            set(installed_with_key(HEX_GRID_KEY)),
            {"hex", "type-3-pentagonal", "type-12-pentagonal"},
        )

    def test_a_sketch_of_an_installed_tiling_is_recognized(self) -> None:
        sketch = load_sketch(SKETCHES / "uniform_2_17_v2_33344_33434.py")

        self.assertEqual(
            sketch_neighbor_map(sketch).key(),
            installed_neighbor_key("uniform-2-17-v2-33344-33434"),
        )
        self.assertIn("no installed tiling has the same neighbors", describe_sketch(sketch))
        self.assertIn(
            "dual of Type 7 Pentagonal (type-7-pentagonal), Type 9 Pentagonal (type-9-pentagonal)",
            describe_sketch(sketch),
        )

    def test_a_twin_is_reported(self) -> None:
        self.assertIn(
            "SAME NEIGHBORS as Hexagonal (hex), Type 3 Pentagonal (type-3-pentagonal), "
            "Type 12 Pentagonal (type-12-pentagonal)",
            describe_sketch(_brick_sketch(1.0)),
        )


if __name__ == "__main__":
    unittest.main()
