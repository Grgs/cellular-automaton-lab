from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import NoReturn

from tests.e2e.playwright_suite_support import (
    playwright_suite_manifest_payload,
    resolve_playwright_suite_definition,
)
from tests.e2e.support_runtime_host import standalone_build_status
from tests.e2e.support_server import ensure_current_frontend_server_build
from tools._common import ROOT_DIR, run_command

MAX_DEFAULT_PLAYWRIGHT_JOBS = 6
PLAYWRIGHT_LIB_ROOT = ROOT_DIR / "output" / "playwright-linux-libs"
PLAYWRIGHT_LIB_DEB_DIR = PLAYWRIGHT_LIB_ROOT / "debs"
PLAYWRIGHT_LIB_EXTRACT_ROOT = PLAYWRIGHT_LIB_ROOT / "root"


def suite_manifest_payload() -> list[dict[str, object]]:
    return playwright_suite_manifest_payload()


def standalone_build_status_payload() -> dict[str, object]:
    return standalone_build_status(ROOT_DIR)


def _run_capture(
    command: list[str],
    *,
    cwd: Path = ROOT_DIR,
    env: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        command,
        cwd=cwd,
        env=env,
        check=False,
        capture_output=True,
        text=True,
    )


def _find_chromium_headless_shell() -> Path | None:
    playwright_cache = Path.home() / ".cache" / "ms-playwright"
    if not playwright_cache.is_dir():
        return None
    candidates = [
        entry / "chrome-headless-shell-linux64" / "chrome-headless-shell"
        for entry in sorted(playwright_cache.iterdir())
        if entry.is_dir() and entry.name.startswith("chromium_headless_shell-")
    ]
    existing = [candidate for candidate in candidates if candidate.exists()]
    return existing[-1] if existing else None


def _linux_repair_message(
    *,
    missing_libraries: list[str],
    packages: list[str] | None = None,
    missing_tools: list[str] | None = None,
    extra_detail: str = "",
) -> str:
    resolved_packages = packages or []
    resolved_missing_tools = missing_tools or []
    lines = [
        "Playwright browser is missing shared libraries on Linux.",
        f"Missing libraries: {', '.join(missing_libraries)}",
    ]
    if resolved_packages:
        lines.append(f"Attempted repair packages: {', '.join(resolved_packages)}")
    if resolved_missing_tools:
        lines.append(f"Missing repair tools: {', '.join(resolved_missing_tools)}")
    lines.append(
        "The local self-repair path currently assumes Debian/Ubuntu-style tooling (`apt`, `apt-cache`, and `dpkg-deb`)."
    )
    lines.append(
        "Install the required runtime libraries manually or rerun in an environment with those packaging tools available."
    )
    lines.append(
        "Preferred browser entrypoints: `python -m tools test e2e`, `npm run test:e2e:playwright:server`, or `npm run test:e2e:playwright:standalone`."
    )
    lines.append("Troubleshooting reference: docs/TESTING.md (Playwright troubleshooting section).")
    if extra_detail:
        lines.append(extra_detail.strip())
    return "\n".join(lines)


def _raise_linux_repair_error(
    *,
    missing_libraries: list[str],
    packages: list[str] | None = None,
    missing_tools: list[str] | None = None,
    extra_detail: str = "",
) -> NoReturn:
    raise SystemExit(
        _linux_repair_message(
            missing_libraries=missing_libraries,
            packages=packages,
            missing_tools=missing_tools,
            extra_detail=extra_detail,
        )
    )


def _prepend_linux_library_path(env: dict[str, str], library_dir: Path) -> dict[str, str]:
    resolved_env = dict(env)
    existing = resolved_env.get("LD_LIBRARY_PATH")
    resolved_env["LD_LIBRARY_PATH"] = f"{library_dir}:{existing}" if existing else str(library_dir)
    return resolved_env


def _ldd_missing_libraries(binary_path: Path, env: dict[str, str]) -> list[str]:
    try:
        result = _run_capture(["ldd", str(binary_path)], env=env)
    except FileNotFoundError as exc:
        raise SystemExit(
            f"`ldd` is required to inspect Playwright browser libraries: {exc}"
        ) from exc
    if result.returncode != 0:
        details = result.stderr or result.stdout or ""
        raise SystemExit(f"ldd failed for {binary_path}:\n{details}")
    missing: list[str] = []
    for line in (result.stdout or "").splitlines():
        stripped = line.strip()
        if stripped.endswith("=> not found"):
            missing.append(stripped.split(" => ", 1)[0] or stripped)
    return missing


def _choose_alsa_package(missing_libraries: list[str]) -> str:
    if shutil.which("apt-cache") is None:
        _raise_linux_repair_error(
            missing_libraries=missing_libraries,
            missing_tools=["apt-cache"],
        )
    for package_name in ("libasound2t64", "libasound2"):
        result = _run_capture(["apt-cache", "policy", package_name])
        if result.returncode == 0 and re.search(r"Candidate:\s+(?!\(none\))", result.stdout or ""):
            return package_name
    _raise_linux_repair_error(
        missing_libraries=missing_libraries,
        packages=["libasound2t64", "libasound2"],
        extra_detail="Unable to resolve an installable ALSA runtime package with `apt-cache policy`.",
    )


def _ensure_linux_playwright_runtime(env: dict[str, str]) -> dict[str, str]:
    if sys.platform != "linux":
        return env
    browser_binary = _find_chromium_headless_shell()
    if browser_binary is None:
        return env

    local_lib_dir = PLAYWRIGHT_LIB_EXTRACT_ROOT / "usr" / "lib" / "x86_64-linux-gnu"
    if local_lib_dir.exists():
        cached_env = _prepend_linux_library_path(env, local_lib_dir)
        if not _ldd_missing_libraries(browser_binary, cached_env):
            return cached_env

    current_missing = _ldd_missing_libraries(browser_binary, env)
    if not current_missing:
        return env

    missing_tools = [
        command for command in ("apt", "apt-cache", "dpkg-deb") if shutil.which(command) is None
    ]
    if missing_tools:
        _raise_linux_repair_error(
            missing_libraries=current_missing,
            missing_tools=missing_tools,
        )

    packages = ["libnspr4", "libnss3", _choose_alsa_package(current_missing)]
    PLAYWRIGHT_LIB_DEB_DIR.mkdir(parents=True, exist_ok=True)
    PLAYWRIGHT_LIB_EXTRACT_ROOT.mkdir(parents=True, exist_ok=True)

    download_result = _run_capture(
        ["apt", "download", *packages],
        cwd=PLAYWRIGHT_LIB_DEB_DIR,
        env=env,
    )
    if download_result.returncode != 0:
        _raise_linux_repair_error(
            missing_libraries=current_missing,
            packages=packages,
            extra_detail=(
                "Automatic browser-library repair failed while running `apt download`.\n"
                + (
                    download_result.stderr
                    or download_result.stdout
                    or "The `apt download` command failed."
                )
            ),
        )

    deb_files = sorted(PLAYWRIGHT_LIB_DEB_DIR.glob("*.deb"))
    for deb_file in deb_files:
        extract_result = _run_capture(
            ["dpkg-deb", "-x", str(deb_file), str(PLAYWRIGHT_LIB_EXTRACT_ROOT)],
            env=env,
        )
        if extract_result.returncode != 0:
            _raise_linux_repair_error(
                missing_libraries=current_missing,
                packages=packages,
                extra_detail=(
                    f"Failed to extract {deb_file.name} with `dpkg-deb -x`.\n"
                    + (extract_result.stderr or extract_result.stdout or "")
                ),
            )

    next_env = _prepend_linux_library_path(env, local_lib_dir)
    remaining_missing = _ldd_missing_libraries(browser_binary, next_env)
    if remaining_missing:
        _raise_linux_repair_error(
            missing_libraries=remaining_missing,
            packages=packages,
            extra_detail="Playwright browser is still missing shared libraries after the local repair attempt.",
        )
    return next_env


def default_playwright_jobs() -> int:
    """Half the cores: each worker drives a browser and its own runtime host."""
    return max(1, min(MAX_DEFAULT_PLAYWRIGHT_JOBS, (os.cpu_count() or 2) // 2))


def build_e2e_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m tools test e2e",
        description="Run Playwright suites through the Python CLI.",
    )
    parser.add_argument("--suite", default="all", help="Playwright suite name to run.")
    parser.add_argument(
        "--list-suites",
        action="store_true",
        help="Print the public Playwright suite manifest and exit.",
    )
    parser.add_argument(
        "--skip-standalone-build",
        action="store_true",
        help="Skip refreshing standalone output before standalone-backed suites.",
    )
    parser.add_argument(
        "--force-standalone-build",
        action="store_true",
        help="Force a standalone rebuild before running standalone-backed suites.",
    )
    parser.add_argument(
        "--env",
        action="append",
        default=[],
        help="Additional KEY=VALUE environment overrides for the selected Playwright suite.",
    )
    parser.add_argument(
        "--jobs",
        type=int,
        default=default_playwright_jobs(),
        help="Number of browser workers to run side by side (default here: %(default)s).",
    )
    return parser


def _parse_env_overrides(assignments: list[str]) -> dict[str, str]:
    overrides: dict[str, str] = {}
    for assignment in assignments:
        key, separator, value = assignment.partition("=")
        if not separator:
            raise SystemExit(f"Expected KEY=VALUE after --env, got {assignment!r}.")
        overrides[key] = value
    return overrides


def _run_worker(
    module: str,
    worker_index: int,
    worker_count: int,
    env: dict[str, str],
) -> tuple[subprocess.CompletedProcess[str], float]:
    start = time.perf_counter()
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "tests.e2e.playwright_worker",
            module,
            str(worker_index),
            str(worker_count),
        ],
        cwd=ROOT_DIR,
        env=env,
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    return result, time.perf_counter() - start


def _run_suite_module(module: str, *, jobs: int, env: dict[str, str]) -> int:
    if jobs == 1:
        return run_command([sys.executable, "-m", "unittest", "-q", module], env=env).returncode
    # Build once up front: workers starting together would otherwise each rebuild.
    ensure_current_frontend_server_build(str(ROOT_DIR), str(ROOT_DIR / "static"))
    exit_code = 0
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        futures = {
            pool.submit(_run_worker, module, index, jobs, env): index for index in range(jobs)
        }
        for future in as_completed(futures):
            result, elapsed = future.result()
            print(f"--- browser worker {futures[future] + 1}/{jobs} ({elapsed:.0f}s)", flush=True)
            print(result.stdout.strip(), flush=True)
            if result.returncode != 0:
                exit_code = 1
    return exit_code


def _ensure_current_standalone_build(
    *,
    force: bool,
    skip: bool,
    env: dict[str, str],
) -> None:
    status = standalone_build_status_payload()
    if skip:
        return
    if not force and bool(status.get("buildCurrent")):
        return
    result = run_command([sys.executable, "-m", "tools", "build", "standalone"], env=env)
    if result.returncode != 0:
        raise SystemExit(result.returncode)


def _run_playwright_suite(
    *,
    suite_name: str,
    skip_standalone_build: bool,
    force_standalone_build: bool,
    env_overrides: dict[str, str],
    jobs: int,
) -> int:
    selected_suite = resolve_playwright_suite_definition(suite_name)
    runtime_env = {
        **os.environ,
        **dict(selected_suite.env),
        **env_overrides,
    }
    runtime_env = _ensure_linux_playwright_runtime(runtime_env)
    if selected_suite.requires_standalone_build:
        _ensure_current_standalone_build(
            force=force_standalone_build,
            skip=skip_standalone_build,
            env=runtime_env,
        )
    return _run_suite_module(selected_suite.module, jobs=jobs, env=runtime_env)


def main(argv: list[str] | None = None) -> int:
    parser = build_e2e_parser()
    args = parser.parse_args(argv)
    if args.list_suites:
        print(json.dumps(suite_manifest_payload(), indent=2))
        return 0
    if args.jobs < 1:
        raise SystemExit("--jobs must be at least 1.")
    if args.skip_standalone_build and args.force_standalone_build:
        raise SystemExit(
            "--skip-standalone-build and --force-standalone-build cannot be used together."
        )
    return _run_playwright_suite(
        suite_name=str(args.suite),
        skip_standalone_build=bool(args.skip_standalone_build),
        force_standalone_build=bool(args.force_standalone_build),
        env_overrides=_parse_env_overrides(list(args.env)),
        jobs=int(args.jobs),
    )
