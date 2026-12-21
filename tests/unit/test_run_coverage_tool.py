import io
import sys
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest import mock

try:
    from tools.run_coverage import main
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tools.run_coverage import main


class RunCoverageTests(unittest.TestCase):
    def test_module_missing_returns_two(self) -> None:
        err_buffer = io.StringIO()
        with (
            mock.patch("tools.run_coverage._coverage_modules_available", return_value=False),
            redirect_stdout(io.StringIO()),
            redirect_stderr(err_buffer),
        ):
            self.assertEqual(main([]), 2)
        self.assertIn("pytest, pytest-cov, or coverage is not installed", err_buffer.getvalue())

    def test_runs_the_unit_suite_then_reports(self) -> None:
        with (
            mock.patch("tools.run_coverage._coverage_modules_available", return_value=True),
            mock.patch("tools.run_coverage._run_suite", return_value=0) as run_suite,
            mock.patch("tools.run_coverage._report", return_value=0) as report,
            mock.patch("tools.run_coverage._emit_xml") as emit_xml,
            mock.patch("tools.run_coverage._emit_html") as emit_html,
            redirect_stdout(io.StringIO()),
        ):
            self.assertEqual(main(["--fail-under", "85"]), 0)
        run_suite.assert_called_once_with()
        report.assert_called_once_with(85.0)
        emit_xml.assert_not_called()
        emit_html.assert_not_called()

    def test_suite_failure_skips_the_report(self) -> None:
        with (
            mock.patch("tools.run_coverage._coverage_modules_available", return_value=True),
            mock.patch("tools.run_coverage._run_suite", return_value=4),
            mock.patch("tools.run_coverage._report") as report,
            redirect_stdout(io.StringIO()),
        ):
            self.assertEqual(main([]), 4)
        report.assert_not_called()

    def test_xml_and_html_emit_after_report(self) -> None:
        with (
            mock.patch("tools.run_coverage._coverage_modules_available", return_value=True),
            mock.patch("tools.run_coverage._run_suite", return_value=0),
            mock.patch("tools.run_coverage._report", return_value=0),
            mock.patch("tools.run_coverage._emit_xml", return_value=0) as emit_xml,
            mock.patch("tools.run_coverage._emit_html", return_value=0) as emit_html,
            redirect_stdout(io.StringIO()),
        ):
            rc = main(["--xml", "output/coverage/coverage.xml", "--html", "output/coverage/html"])
        self.assertEqual(rc, 0)
        emit_xml.assert_called_once_with(Path("output/coverage/coverage.xml"))
        emit_html.assert_called_once_with(Path("output/coverage/html"))


if __name__ == "__main__":
    unittest.main()
