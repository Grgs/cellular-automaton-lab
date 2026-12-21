"""What a browser test leaves behind: a screenshot, the page, its console, and its storage."""

from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING, Any

from playwright.sync_api import Page

if TYPE_CHECKING:
    from tests.e2e.support_runtime_host import BrowserRuntimeHost


E2E_ARTIFACTS_DIR_ENV = "E2E_ARTIFACTS_DIR"
E2E_CAPTURE_SUCCESS_ARTIFACTS_ENV = "E2E_CAPTURE_SUCCESS_ARTIFACTS"


def sanitize_artifact_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "-", name).strip(".-") or "unnamed"


def create_artifact_dir(
    *,
    name: str,
    root: Path | None = None,
    temp_prefix: str = "cellular-automaton-browser-artifacts-",
) -> Path:
    configured_root = os.environ.get(E2E_ARTIFACTS_DIR_ENV)
    artifact_root = root or (Path(configured_root) if configured_root else None)
    if artifact_root is None:
        return Path(tempfile.mkdtemp(prefix=temp_prefix))
    artifact_dir = artifact_root / sanitize_artifact_name(name)
    if artifact_dir.exists():
        shutil.rmtree(artifact_dir)
    artifact_dir.mkdir(parents=True, exist_ok=True)
    return artifact_dir


def capture_browser_artifacts(
    artifact_dir: Path,
    *,
    host: BrowserRuntimeHost,
    page: Page | None,
    console_messages: list[str] | None,
    run_manifest: dict[str, Any] | None = None,
) -> None:
    artifact_dir.mkdir(parents=True, exist_ok=True)
    if page is not None and not page.is_closed():
        page.screenshot(path=str(artifact_dir / "page.png"), full_page=True)
        (artifact_dir / "page.html").write_text(page.content(), encoding="utf-8")
    (artifact_dir / "console.txt").write_text(
        "\n".join(console_messages) if console_messages else "(no console messages)",
        encoding="utf-8",
    )
    if run_manifest is not None:
        (artifact_dir / "run-manifest.json").write_text(
            json.dumps(run_manifest, indent=2, sort_keys=True), encoding="utf-8"
        )
    host.capture_failure_artifacts(artifact_dir, page)


def wait_for_page_bootstrapped(page: Page, *, timeout_ms: int = 30_000) -> None:
    """Wait until the app has put the route in the address on screen."""
    page.wait_for_function("() => window.__appReady === true", timeout=timeout_ms)
