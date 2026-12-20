from __future__ import annotations

import io
import json
import shutil
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from backend.simulation.topology import build_topology
from tools.render_review.family_sample_workbench import (
    build_structural_summary,
    main,
    resolve_sample_request,
)


class FamilySampleWorkbenchToolTests(unittest.TestCase):
    def test_request_defaults_to_a_structural_run_on_the_standalone_host(self) -> None:
        request = resolve_sample_request(
            ["--family", "pinwheel", "--patch-depth", "3", "--artifact-dir", "unused"]
        )

        self.assertEqual((request.family, request.patch_depth), ("pinwheel", 3))
        self.assertFalse(request.browser_review)
        self.assertEqual((request.host, request.theme), ("standalone", "light"))

    def test_request_rejects_families_and_depths_it_cannot_sample(self) -> None:
        for family, depth, message in (
            ("square", "3", "does not use patch depth"),
            ("no-such-tiling", "3", "Unsupported topology family"),
            ("pinwheel", "-1", "must be non-negative"),
        ):
            stderr = io.StringIO()
            with (
                self.subTest(family=family, depth=depth),
                redirect_stderr(stderr),
                self.assertRaises(SystemExit),
            ):
                resolve_sample_request(["--family", family, f"--patch-depth={depth}"])
            self.assertIn(message, stderr.getvalue())

    def test_default_artifact_dirs_are_unique_across_repeated_runs(self) -> None:
        argv = ["--family", "shield", "--patch-depth", "3"]
        first = resolve_sample_request(argv).artifact_dir
        second = resolve_sample_request(argv).artifact_dir
        try:
            self.assertNotEqual(first, second)
        finally:
            shutil.rmtree(first, ignore_errors=True)
            shutil.rmtree(second, ignore_errors=True)

    def test_structural_summary_combines_observation_and_validation(self) -> None:
        topology = build_topology("pinwheel", 0, 0, 3)
        summary = build_structural_summary(topology)

        self.assertEqual((summary["family"], summary["patchDepth"]), ("pinwheel", 3))
        self.assertEqual(summary["total_cells"], topology.cell_count)
        self.assertTrue(summary["signature"])
        self.assertTrue(summary["validation"]["isValid"])
        self.assertEqual(summary["validation"]["graphComponentCount"], 1)
        self.assertEqual(summary["validation"]["overlapPairCount"], 0)

    def test_main_writes_the_shipped_topology_and_its_summary(self) -> None:
        with tempfile.TemporaryDirectory(prefix="family-sample-workbench-") as tmpdir:
            artifact_dir = Path(tmpdir) / "workbench"
            with redirect_stdout(io.StringIO()):
                exit_code = main(
                    [
                        "--family",
                        "shield",
                        "--patch-depth",
                        "2",
                        "--artifact-dir",
                        str(artifact_dir),
                    ]
                )
            topology = json.loads((artifact_dir / "sample-topology.json").read_text("utf-8"))
            summary = json.loads((artifact_dir / "sample-summary.json").read_text("utf-8"))

        shipped = build_topology("shield", 0, 0, 2)
        self.assertEqual(exit_code, 0)
        self.assertEqual(topology, json.loads(json.dumps(shipped.to_dict())))
        self.assertEqual(summary["total_cells"], shipped.cell_count)
        self.assertNotIn("renderReview", summary)
