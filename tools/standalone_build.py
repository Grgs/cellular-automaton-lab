"""Build the static site: Python exports the data, then Vite builds the page.

``python -m tools build data`` writes what the browser reads at run time into
``output/app-data/``: the bootstrap catalog and one file per tiling. Vite serves
that folder as its public directory, so ``npm run dev`` and ``vite build`` both
see it. ``python -m tools build standalone`` does both steps and writes the site
to ``output/standalone/``.
"""

from __future__ import annotations

import argparse
import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

from backend.bootstrap_data import build_bootstrap_payload
from tools._common import (
    ROOT_DIR,
    collect_files,
    read_command_output,
    resolve_node_executable,
    run_command,
)
from tools.provenance import (
    compute_source_fingerprint as compute_source_fingerprint,
)
from tools.provenance import (
    git_dirty_status as git_dirty_status,
)
from tools.provenance import (
    iter_source_fingerprint_paths as iter_source_fingerprint_paths,
)
from tools.standalone_wall_data import write_wall_data

APP_NAME = "cellular-automaton-lab"
OUTPUT_DIR = ROOT_DIR / "output" / "standalone"
APP_DATA_DIR = ROOT_DIR / "output" / "app-data"
BOOTSTRAP_FILE_NAME = "standalone-bootstrap.json"
# The Python sources the exported data is computed from.
_DATA_SOURCE_DIRS = ("backend", "config")
_DATA_SOURCE_FILES = ("tools/standalone_build.py", "tools/standalone_wall_data.py")
_DATA_FINGERPRINT_NAME = ".source-fingerprint"


def build_parser(root: Path = ROOT_DIR) -> argparse.ArgumentParser:
    del root
    return argparse.ArgumentParser(
        prog="python -m tools build standalone",
        description="Build the static site into output/standalone/ and write a build manifest.",
    )


def build_data_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m tools build data",
        description="Export the bootstrap catalog and the tilings into output/app-data/.",
    )
    parser.add_argument(
        "--if-stale",
        action="store_true",
        help="Skip the export when no Python source it depends on has changed.",
    )
    return parser


def _data_source_paths() -> tuple[str, ...]:
    paths = [
        path.relative_to(ROOT_DIR).as_posix()
        for directory in _DATA_SOURCE_DIRS
        for path in collect_files(
            ROOT_DIR / directory,
            lambda path: path.suffix in {".py", ".json"} and "__pycache__" not in path.parts,
        )
    ]
    return tuple(sorted({*paths, *_DATA_SOURCE_FILES}))


def _data_fingerprint() -> str:
    return compute_source_fingerprint(ROOT_DIR, _data_source_paths())


def app_data_is_current(output_dir: Path = APP_DATA_DIR) -> bool:
    """Whether ``output_dir`` was exported from the Python sources as they are now."""
    stamp = output_dir / _DATA_FINGERPRINT_NAME
    return stamp.is_file() and stamp.read_text(encoding="utf-8") == _data_fingerprint()


def export_bootstrap_data(output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    payload = build_bootstrap_payload({"app_name": APP_NAME})
    output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def write_app_data(output_dir: Path = APP_DATA_DIR) -> None:
    """Export everything the page reads at run time."""
    shutil.rmtree(output_dir, ignore_errors=True)
    export_bootstrap_data(output_dir / BOOTSTRAP_FILE_NAME)
    write_wall_data(output_dir / "wall-data")
    (output_dir / _DATA_FINGERPRINT_NAME).write_text(_data_fingerprint(), encoding="utf-8")


def build_frontend() -> None:
    vite_path = ROOT_DIR / "node_modules" / "vite" / "bin" / "vite.js"
    result = run_command([resolve_node_executable(), str(vite_path), "build"])
    if result.returncode != 0:
        raise SystemExit(result.returncode)
    # Vite copies the public directory, stamp included; the site needs no stamp.
    (OUTPUT_DIR / _DATA_FINGERPRINT_NAME).unlink(missing_ok=True)
    # Serve files that start with an underscore on GitHub Pages too.
    (OUTPUT_DIR / ".nojekyll").write_text("", encoding="utf-8")


def write_build_manifest() -> None:
    source_files = iter_source_fingerprint_paths(ROOT_DIR)
    manifest = {
        "builtAt": datetime.now(tz=UTC).isoformat(),
        "gitHead": read_command_output(["git", "rev-parse", "HEAD"]),
        "gitDirty": git_dirty_status(ROOT_DIR),
        "sourceFingerprint": compute_source_fingerprint(ROOT_DIR, source_files),
        "sourceFiles": list(source_files),
    }
    (OUTPUT_DIR / "build-manifest.json").write_text(
        json.dumps(manifest, indent=2),
        encoding="utf-8",
    )


def build_standalone() -> int:
    if not app_data_is_current():
        write_app_data()
    build_frontend()
    write_build_manifest()
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = build_parser(ROOT_DIR)
    parser.parse_args(argv)
    return build_standalone()


def build_data_main(argv: list[str] | None = None) -> int:
    args = build_data_parser().parse_args(argv)
    if args.if_stale and app_data_is_current():
        print(f"{APP_DATA_DIR.relative_to(ROOT_DIR).as_posix()} is current.")
        return 0
    write_app_data()
    return 0
