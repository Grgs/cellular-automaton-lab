from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from tests.e2e.support_runtime_host import ensure_current_standalone_build
from tools.cli import main as tools_main

ROOT_DIR = Path(__file__).resolve().parents[2]


class FamilySampleWorkbenchBrowserIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        super().setUpClass()
        ensure_current_standalone_build(str(ROOT_DIR))

    def test_browser_review_renders_the_injected_sample_topology(self) -> None:
        with tempfile.TemporaryDirectory(prefix="family-sample-workbench-browser-") as tmpdir:
            exit_code = tools_main(
                [
                    "browser",
                    "workbench-samples",
                    "--family",
                    "shield",
                    "--patch-depth",
                    "3",
                    "--browser-review",
                    "--artifact-dir",
                    tmpdir,
                ]
            )

            self.assertEqual(exit_code, 0)
            summary = json.loads((Path(tmpdir) / "sample-summary.json").read_text("utf-8"))
            review = summary["renderReview"]
            self.assertEqual(review["consistency"]["reviewTarget"]["mode"], "injected_topology")
            self.assertEqual(
                review["consistency"]["browserState"]["topologyCellCount"],
                summary["total_cells"],
            )
            self.assertTrue(Path(review["summaryPath"]).exists())
            self.assertTrue(Path(review["pngPath"]).exists())
            self.assertTrue(review["settleDiagnostics"]["settled"])
