from __future__ import annotations

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class PlaywrightRunnerToolTests(unittest.TestCase):
    def test_list_suites_reports_public_playwright_suites(self) -> None:
        result = subprocess.run(
            [sys.executable, "-m", "tools", "test", "playwright-suites"],
            cwd=ROOT,
            check=True,
            capture_output=True,
            text=True,
        )
        payload = json.loads(result.stdout)
        suite_names = [entry["name"] for entry in payload]

        self.assertEqual(
            suite_names,
            ["all", "compare_workbench", "wall", "site"],
        )


if __name__ == "__main__":
    unittest.main()
