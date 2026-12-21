"""Run the backend unit tests under pytest-cov and emit a report.

Mirrors the CI workflow locally so contributors can reproduce the same
backend coverage numbers without pushing a branch. Coverage configuration
lives in `pyproject.toml`; this tool only runs the suite and reports.

Examples:

    py -3 tools/run_coverage.py
    py -3 tools/run_coverage.py --fail-under 80
    py -3 tools/run_coverage.py --xml output/coverage/coverage.xml
    py -3 tools/run_coverage.py --html output/coverage/html
"""

from __future__ import annotations

import argparse
import importlib.util
import os
import subprocess
import sys
from pathlib import Path
from typing import Final

ROOT_DIR: Final[Path] = Path(__file__).resolve().parents[1]
DATA_FILE: Final[str] = ".coverage"
TEST_DIR: Final[str] = "tests/unit"


def _run(cmd: list[str], env: dict[str, str] | None = None) -> int:
    return subprocess.run(cmd, cwd=ROOT_DIR, check=False, env=env).returncode


def _coverage(*args: str) -> list[str]:
    return [sys.executable, "-m", "coverage", *args]


def _run_suite() -> int:
    print(f"\n=== Running pytest-cov for {TEST_DIR} ===", flush=True)
    env = os.environ.copy()
    env["COVERAGE_FILE"] = DATA_FILE
    return _run(
        [
            sys.executable,
            "-m",
            "pytest",
            "-q",
            "-s",
            TEST_DIR,
            "-n",
            "auto",
            "--cov=backend",
            "--cov=tools",
            "--cov-config=pyproject.toml",
            "--cov-context=test",
            "--cov-report=",
        ],
        env,
    )


def _report(fail_under: float | None) -> int:
    args: list[str] = ["report", "-m", f"--data-file={DATA_FILE}"]
    if fail_under is not None:
        args.append(f"--fail-under={fail_under:g}")
    return _run(_coverage(*args))


def _emit_xml(output: Path) -> int:
    output.parent.mkdir(parents=True, exist_ok=True)
    return _run(_coverage("xml", f"--data-file={DATA_FILE}", "-o", str(output)))


def _emit_html(output: Path) -> int:
    output.mkdir(parents=True, exist_ok=True)
    return _run(_coverage("html", f"--data-file={DATA_FILE}", "-d", str(output)))


def _coverage_modules_available() -> bool:
    return all(
        importlib.util.find_spec(module_name) is not None
        for module_name in ("coverage", "pytest", "pytest_cov")
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument(
        "--fail-under",
        type=float,
        default=None,
        help="fail the run when overall line coverage drops below this percentage",
    )
    parser.add_argument(
        "--xml", type=Path, default=None, help="write a Cobertura XML report to this path"
    )
    parser.add_argument(
        "--html", type=Path, default=None, help="write an HTML report into this directory"
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)

    if not _coverage_modules_available():
        print(
            "pytest, pytest-cov, or coverage is not installed; "
            "install requirements-dev.txt before running this tool.",
            file=sys.stderr,
        )
        return 2

    rc = _run_suite()
    if rc != 0:
        return rc

    print(f"\n=== Coverage report ({DATA_FILE}) ===", flush=True)
    final_rc = _report(args.fail_under)
    if final_rc != 0 and args.fail_under is None:
        return final_rc

    if args.xml is not None and (xml_rc := _emit_xml(args.xml)) != 0:
        return xml_rc
    if args.html is not None and (html_rc := _emit_html(args.html)) != 0:
        return html_rc
    return final_rc


if __name__ == "__main__":
    raise SystemExit(main())
