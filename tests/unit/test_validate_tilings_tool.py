import io
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.simulation.topology_validation import TopologyValidationResult
from tools.validate_tilings import iter_validation_targets, main


class ValidateTilingsToolTests(unittest.TestCase):
    def test_iter_validation_targets_covers_mixed_and_penrose_geometries(self) -> None:
        targets = dict(iter_validation_targets())

        self.assertIn("archimedean-4-8-8", targets)
        self.assertIn("trihexagonal-3-6-3-6", targets)
        self.assertIn("rhombille", targets)
        self.assertIn("floret-pentagonal", targets)
        self.assertIn("deltoidal-trihexagonal", targets)
        self.assertIn("spectre", targets)
        self.assertIn("taylor-socolar", targets)
        self.assertIn("chair", targets)
        self.assertIn("robinson-triangles", targets)
        self.assertIn("hat-monotile", targets)
        self.assertIn("tuebingen-triangle", targets)
        self.assertIn("dodecagonal-square-triangle", targets)
        self.assertIn("shield", targets)
        self.assertIn("pinwheel", targets)
        self.assertIn("penrose-p1-pentagon-boat-star", targets)
        self.assertIn("penrose-p3-rhombs", targets)
        self.assertIn("penrose-p3-rhombs-vertex", targets)
        self.assertEqual(targets["archimedean-4-8-8"]["width"], 3)
        self.assertEqual(targets["penrose-p3-rhombs"]["patch_depth"], 3)
        self.assertEqual(targets["spectre"]["patch_depth"], 3)
        self.assertEqual(targets["taylor-socolar"]["patch_depth"], 3)
        self.assertEqual(targets["chair"]["patch_depth"], 3)
        self.assertEqual(targets["robinson-triangles"]["patch_depth"], 3)
        self.assertEqual(targets["hat-monotile"]["patch_depth"], 3)
        self.assertEqual(targets["tuebingen-triangle"]["patch_depth"], 3)
        self.assertEqual(targets["dodecagonal-square-triangle"]["patch_depth"], 3)
        self.assertEqual(targets["shield"]["patch_depth"], 3)
        self.assertEqual(targets["pinwheel"]["patch_depth"], 3)
        self.assertEqual(targets["penrose-p1-pentagon-boat-star"]["patch_depth"], 3)

    def test_main_passes_every_catalog_tiling(self) -> None:
        output = io.StringIO()
        with redirect_stdout(output):
            self.assertEqual(main(), 0)

        for geometry, _ in iter_validation_targets():
            self.assertIn(f"PASS {geometry} (", output.getvalue())

    def test_main_reports_an_invalid_tiling(self) -> None:
        broken = TopologyValidationResult(
            geometry="shield",
            checked_cell_count=3,
            overlapping_pairs=(("a", "b"),),
        )
        output = io.StringIO()
        with (
            patch(
                "tools.validate_tilings.validate_manifest_tilings",
                return_value=(("shield", broken),),
            ),
            redirect_stdout(output),
        ):
            self.assertEqual(main(), 1)

        self.assertIn("shield: FAIL (3 cells)", output.getvalue())
        self.assertIn("overlaps: a/b", output.getvalue())


if __name__ == "__main__":
    unittest.main()
