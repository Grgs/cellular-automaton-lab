from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from abc import ABC, abstractmethod
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path
from typing import Any, Protocol

from playwright.sync_api import Page

from tools.provenance import (
    compute_source_fingerprint as compute_source_fingerprint_value,
)
from tools.provenance import (
    git_dirty_status,
    iter_source_fingerprint_paths,
    read_git_output,
)

_EXTERNAL_RUNTIME_HOST_KIND_ENV = "E2E_EXTERNAL_RUNTIME_HOST_KIND"
_EXTERNAL_RUNTIME_BASE_URL_ENV = "E2E_EXTERNAL_RUNTIME_BASE_URL"
_EXTERNAL_RUNTIME_STDOUT_PATH_ENV = "E2E_EXTERNAL_RUNTIME_STDOUT_PATH"
_EXTERNAL_RUNTIME_STDERR_PATH_ENV = "E2E_EXTERNAL_RUNTIME_STDERR_PATH"

_STANDALONE_REQUIRED_OUTPUTS = (
    "index.html",
    "standalone-bootstrap.json",
    "wall-data/index.json",
)
_STANDALONE_BUILD_MANIFEST_NAME = "build-manifest.json"


class PollingProcess(Protocol):
    def poll(self) -> int | None: ...


def find_available_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_until_ready(
    base_url: str,
    *,
    timeout_seconds: float = 20,
    process: PollingProcess | None = None,
) -> None:
    deadline = time.monotonic() + timeout_seconds
    while True:
        try:
            with urllib.request.urlopen(f"{base_url}/", timeout=1):
                return
        except Exception:
            exit_code = None if process is None else process.poll()
            if exit_code is not None:
                raise RuntimeError(
                    f"Host exited before becoming ready (exit code {exit_code})."
                ) from None
            if time.monotonic() > deadline:
                raise RuntimeError("Host did not start in time.") from None
            time.sleep(0.05)


def cleanup_temporary_directory(
    tempdir: tempfile.TemporaryDirectory[str], *, retries: int = 20, delay_seconds: float = 0.1
) -> None:
    for attempt in range(retries):
        try:
            tempdir.cleanup()
            return
        except PermissionError:
            if attempt == retries - 1:
                raise
            time.sleep(delay_seconds)


class HostProcess:
    """A local web host run as a child process, with its output kept in log files."""

    def __init__(self, label: str, log_prefix: str) -> None:
        self.label = label
        self.log_dir = tempfile.TemporaryDirectory(prefix=f"cellular-automaton-{log_prefix}-logs-")
        self.stdout_path = Path(self.log_dir.name) / f"{log_prefix}-stdout.log"
        self.stderr_path = Path(self.log_dir.name) / f"{log_prefix}-stderr.log"
        self._process: subprocess.Popen[str] | None = None

    @property
    def running(self) -> bool:
        return self._process is not None and self._process.poll() is None

    def start(
        self,
        command: list[str],
        *,
        base_url: str,
        cwd: Path,
        env: dict[str, str] | None = None,
    ) -> None:
        # The child keeps its own copies of the log handles, so ours close at once.
        with (
            self.stdout_path.open("a", encoding="utf-8") as stdout,
            self.stderr_path.open("a", encoding="utf-8") as stderr,
        ):
            self._process = subprocess.Popen(
                command, cwd=cwd, env=env, stdout=stdout, stderr=stderr, text=True
            )
        try:
            wait_until_ready(base_url, process=self._process)
        except Exception as exc:
            raise RuntimeError(
                f"{self.label} did not become ready for browser tests.\n{self._log_tail()}"
            ) from exc

    def stop(self) -> None:
        if self._process is None:
            return
        self._process.terminate()
        try:
            self._process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            self._process.kill()
            self._process.wait(timeout=5)
        self._process = None

    def close(self) -> None:
        self.stop()
        cleanup_temporary_directory(self.log_dir)

    def _log_tail(self) -> str:
        details = [f"stdout_log={self.stdout_path}", f"stderr_log={self.stderr_path}"]
        for name, path in (("stdout", self.stdout_path), ("stderr", self.stderr_path)):
            tail = path.read_text(encoding="utf-8").splitlines()[-20:]
            if tail:
                details.append(f"{name}_tail:\n" + "\n".join(tail))
        return "\n".join(details)


def compute_source_fingerprint(root: Path) -> tuple[str, tuple[str, ...]]:
    relative_paths = iter_source_fingerprint_paths(root)
    return compute_source_fingerprint_value(root, relative_paths), relative_paths


@lru_cache(maxsize=4)
def current_repo_provenance(root_path: str) -> dict[str, Any]:
    root = Path(root_path)
    source_fingerprint, source_files = compute_source_fingerprint(root)
    git_head = read_git_output(root, "rev-parse", "HEAD")
    git_dirty = git_dirty_status(root)
    return {
        "gitHead": git_head,
        "gitDirty": git_dirty,
        "sourceFingerprint": source_fingerprint,
        "sourceFileCount": len(source_files),
    }


def load_standalone_build_manifest(output_dir: Path) -> dict[str, Any] | None:
    manifest_path = output_dir / _STANDALONE_BUILD_MANIFEST_NAME
    if not manifest_path.exists():
        return None
    payload = json.loads(manifest_path.read_text(encoding="utf-8"))
    source_files = payload.get("sourceFiles")
    return {
        "manifestPath": str(manifest_path),
        "builtAt": payload.get("builtAt"),
        "gitHead": payload.get("gitHead"),
        "gitDirty": payload.get("gitDirty"),
        "sourceFingerprint": payload.get("sourceFingerprint"),
        "sourceFileCount": len(source_files) if isinstance(source_files, list) else None,
    }


def build_runtime_provenance_report(
    *,
    host_kind: str,
    current_repo: dict[str, Any],
    standalone_build: dict[str, Any] | None,
) -> dict[str, Any]:
    warnings: list[str] = []
    current_git_head = current_repo.get("gitHead")
    current_source_fingerprint = current_repo.get("sourceFingerprint")
    if current_git_head is None:
        warnings.append("Current checkout git HEAD is unavailable.")
    if current_repo.get("gitDirty") is None:
        warnings.append("Current checkout dirty-state provenance is unavailable.")

    comparison: dict[str, bool | None] = {
        "gitHeadMatches": None,
        "fingerprintMatches": None,
    }
    if host_kind == "standalone":
        if standalone_build is None:
            warnings.append("Standalone build manifest is missing.")
        else:
            standalone_git_head = standalone_build.get("gitHead")
            standalone_source_fingerprint = standalone_build.get("sourceFingerprint")
            if standalone_build.get("gitDirty") is True:
                warnings.append("Standalone bundle was built from a dirty checkout.")
            if standalone_git_head is None:
                warnings.append("Standalone build git HEAD is unavailable.")
            if standalone_source_fingerprint is None:
                warnings.append("Standalone build source fingerprint is unavailable.")
            if current_git_head is not None and standalone_git_head is not None:
                comparison["gitHeadMatches"] = current_git_head == standalone_git_head
                if comparison["gitHeadMatches"] is False:
                    warnings.append(
                        f"Standalone build git HEAD {standalone_git_head} does not match current checkout HEAD {current_git_head}."
                    )
            if current_source_fingerprint is not None and standalone_source_fingerprint is not None:
                comparison["fingerprintMatches"] = (
                    current_source_fingerprint == standalone_source_fingerprint
                )
                if comparison["fingerprintMatches"] is False:
                    warnings.append(
                        "Standalone build source fingerprint does not match the current checkout."
                    )

    return {
        "hostKind": host_kind,
        "currentRepo": current_repo,
        "standaloneBuild": standalone_build,
        "comparison": comparison,
        "warnings": warnings,
    }


def _standalone_output_dir(root: Path) -> Path:
    return root / "output" / "standalone"


def missing_standalone_output_files(output_dir: Path) -> list[str]:
    return [
        relative_path
        for relative_path in _STANDALONE_REQUIRED_OUTPUTS
        if not (output_dir / relative_path).exists()
    ]


def standalone_build_status(root: Path) -> dict[str, Any]:
    output_dir = _standalone_output_dir(root)
    missing_outputs = missing_standalone_output_files(output_dir)
    standalone_build = load_standalone_build_manifest(output_dir)
    current_repo = current_repo_provenance(str(root))
    provenance = build_runtime_provenance_report(
        host_kind="standalone",
        current_repo=current_repo,
        standalone_build=standalone_build,
    )
    fingerprint_matches = provenance["comparison"].get("fingerprintMatches")
    build_current = (
        len(missing_outputs) == 0 and standalone_build is not None and fingerprint_matches is True
    )
    if missing_outputs:
        reason = "required outputs are missing"
    elif standalone_build is None:
        reason = "build manifest is missing"
    elif fingerprint_matches is False:
        reason = "source fingerprint differs from current checkout"
    elif fingerprint_matches is None:
        reason = "build provenance is incomplete"
    else:
        reason = "standalone build outputs are current"
    return {
        "outputDir": str(output_dir),
        "requiredOutputsPresent": len(missing_outputs) == 0,
        "missingOutputs": missing_outputs,
        "manifestPresent": standalone_build is not None,
        "buildCurrent": build_current,
        "reason": reason,
        "recommendedBuildCommand": "python -m tools build standalone",
        "preferredBrowserCommand": "python -m tools test e2e",
        "runtimeProvenance": provenance,
    }


@lru_cache(maxsize=4)
def ensure_current_standalone_build(root_path: str) -> None:
    root = Path(root_path)
    status = standalone_build_status(root)
    if bool(status.get("buildCurrent")):
        return
    command = [sys.executable, "-m", "tools", "build", "standalone"]
    result = subprocess.run(
        command,
        cwd=root,
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        stdout = f"\nstdout:\n{result.stdout}" if result.stdout else ""
        stderr = f"\nstderr:\n{result.stderr}" if result.stderr else ""
        raise RuntimeError(
            "Standalone build refresh failed while preparing standalone-backed Python tests. "
            "Run `python -m tools build standalone` manually and fix the build error if it "
            f"persists.{stdout}{stderr}"
        )
    refreshed_status = standalone_build_status(root)
    if bool(refreshed_status.get("buildCurrent")):
        return
    reason = str(refreshed_status.get("reason") or "standalone build is stale")
    warnings = refreshed_status.get("runtimeProvenance", {}).get("warnings", [])
    warning_text = ""
    if isinstance(warnings, list) and warnings:
        warning_text = " " + " ".join(str(warning) for warning in warnings)
    raise RuntimeError(
        "Standalone build refresh completed, but the bundle is still not current: "
        f"{reason}.{warning_text} Run `python -m tools build standalone` manually and inspect "
        "the generated output/standalone/build-manifest.json."
    )


_READ_STORAGE_SCRIPT = """() => ({
    localStorage: Object.fromEntries(
        Object.keys(window.localStorage).map((key) => [key, window.localStorage.getItem(key)]),
    ),
    appReady: window.__appReady === true,
    hash: window.location.hash,
})"""


def _write_json_artifact(
    artifact_dir: Path,
    name: str,
    read: Callable[[], object],
) -> None:
    """Save what ``read`` returns, or the error it raised, for a failed test."""
    try:
        (artifact_dir / f"{name}.json").write_text(json.dumps(read(), indent=2), encoding="utf-8")
    except Exception as exc:
        (artifact_dir / f"{name}-error.txt").write_text(str(exc), encoding="utf-8")


def _capture_standalone_artifacts(artifact_dir: Path, page: Page | None) -> None:
    if page is None or page.is_closed():
        return
    _write_json_artifact(
        artifact_dir,
        "storage",
        lambda: page.evaluate(_READ_STORAGE_SCRIPT),
    )


def _capture_host_logs(
    artifact_dir: Path,
    kind: str,
    stdout_path: Path | None,
    stderr_path: Path | None,
) -> None:
    for stream, source in (("stdout", stdout_path), ("stderr", stderr_path)):
        if source is not None and source.exists() and source.stat().st_size > 0:
            shutil.copyfile(source, artifact_dir / f"{kind}-{stream}.log")
    (artifact_dir / f"{kind}-log-paths.txt").write_text(
        f"stdout={stdout_path}\nstderr={stderr_path}\n",
        encoding="utf-8",
    )


class BrowserRuntimeHost(ABC):
    def __init__(self) -> None:
        self.root = Path(__file__).resolve().parents[2]

    @property
    @abstractmethod
    def base_url(self) -> str:
        raise NotImplementedError

    @abstractmethod
    def start(self) -> None:
        raise NotImplementedError

    @abstractmethod
    def stop(self) -> None:
        raise NotImplementedError

    def before_test(self) -> None:
        return None

    @abstractmethod
    def close(self) -> None:
        raise NotImplementedError

    @abstractmethod
    def capture_failure_artifacts(self, artifact_dir: Path, page: Page | None) -> None:
        raise NotImplementedError


class StandaloneRuntimeHost(BrowserRuntimeHost):
    def __init__(self) -> None:
        super().__init__()
        self.output_dir = self.root / "output" / "standalone"
        self.process = HostProcess("Standalone static host", "standalone")
        self._base_url = f"http://127.0.0.1:{find_available_port()}"

    @property
    def base_url(self) -> str:
        return self._base_url

    def _ensure_required_output_files(self) -> None:
        missing_outputs = missing_standalone_output_files(self.output_dir)
        if missing_outputs:
            formatted_outputs = "\n".join(
                f"- output/standalone/{relative_path}" for relative_path in missing_outputs
            )
            raise RuntimeError(
                "The built site is missing files, so the static host cannot start.\n"
                f"{formatted_outputs}\n"
                "Browser suites run directly expect a built site.\n"
                "Preferred local path: `python -m tools test e2e`\n"
                "Build only: `python -m tools build standalone`"
            )

    def start(self) -> None:
        if self.process.running:
            return
        self._ensure_required_output_files()
        port = find_available_port()
        self._base_url = f"http://127.0.0.1:{port}"
        self.process.start(
            [sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"],
            base_url=self._base_url,
            cwd=self.output_dir,
        )

    def stop(self) -> None:
        self.process.stop()

    def before_test(self) -> None:
        # The host only serves static files, and each test has its own browser
        # context, so a running host carries nothing from one test to the next.
        self.start()

    def close(self) -> None:
        self.process.close()

    def capture_failure_artifacts(self, artifact_dir: Path, page: Page | None) -> None:
        _capture_standalone_artifacts(artifact_dir, page)
        _capture_host_logs(
            artifact_dir, "standalone", self.process.stdout_path, self.process.stderr_path
        )


class ExternalRuntimeHost(BrowserRuntimeHost):
    def __init__(
        self,
        *,
        kind: str,
        base_url: str,
        stdout_path: str | None = None,
        stderr_path: str | None = None,
    ) -> None:
        super().__init__()
        self.kind = kind
        self._base_url = base_url.rstrip("/")
        self.stdout_path = Path(stdout_path) if stdout_path else None
        self.stderr_path = Path(stderr_path) if stderr_path else None

    @property
    def base_url(self) -> str:
        return self._base_url

    def start(self) -> None:
        return None

    def stop(self) -> None:
        return None

    def before_test(self) -> None:
        return None

    def close(self) -> None:
        return None

    def capture_failure_artifacts(self, artifact_dir: Path, page: Page | None) -> None:
        _capture_standalone_artifacts(artifact_dir, page)
        _capture_host_logs(artifact_dir, self.kind, self.stdout_path, self.stderr_path)


def create_runtime_host(kind: str) -> BrowserRuntimeHost:
    external_kind = os.environ.get(_EXTERNAL_RUNTIME_HOST_KIND_ENV)
    external_base_url = os.environ.get(_EXTERNAL_RUNTIME_BASE_URL_ENV)
    if external_kind == kind and external_base_url:
        return ExternalRuntimeHost(
            kind=kind,
            base_url=external_base_url,
            stdout_path=os.environ.get(_EXTERNAL_RUNTIME_STDOUT_PATH_ENV),
            stderr_path=os.environ.get(_EXTERNAL_RUNTIME_STDERR_PATH_ENV),
        )
    if kind == "standalone":
        return StandaloneRuntimeHost()
    raise ValueError(f"Unknown browser runtime host kind '{kind}'.")
