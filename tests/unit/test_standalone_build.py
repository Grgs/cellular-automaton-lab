from __future__ import annotations

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools import standalone_build


class AppDataFreshnessTests(unittest.TestCase):
    def test_exported_data_is_current_until_a_source_changes(self) -> None:
        with tempfile.TemporaryDirectory(prefix="app-data-") as tmpdir:
            output_dir = Path(tmpdir)
            self.assertFalse(standalone_build.app_data_is_current(output_dir))

            with patch.object(standalone_build, "_data_fingerprint", return_value="first"):
                (output_dir / ".source-fingerprint").write_text("first", encoding="utf-8")
                self.assertTrue(standalone_build.app_data_is_current(output_dir))
            with patch.object(standalone_build, "_data_fingerprint", return_value="second"):
                self.assertFalse(standalone_build.app_data_is_current(output_dir))

    def test_data_sources_cover_the_generator_and_not_the_frontend(self) -> None:
        paths = standalone_build._data_source_paths()

        self.assertIn("tools/standalone_wall_data.py", paths)
        self.assertIn("backend/bootstrap_data.py", paths)
        self.assertTrue(any(path.startswith("config/") for path in paths))
        self.assertFalse(any(path.startswith("frontend/") for path in paths))
        self.assertFalse(any("__pycache__" in path for path in paths))

    def test_skipping_a_current_export(self) -> None:
        with (
            patch.object(standalone_build, "app_data_is_current", return_value=True),
            patch.object(standalone_build, "write_app_data") as write_app_data,
        ):
            self.assertEqual(standalone_build.build_data_main(["--if-stale"]), 0)
        write_app_data.assert_not_called()


if __name__ == "__main__":
    unittest.main()
