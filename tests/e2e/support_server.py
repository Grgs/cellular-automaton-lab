import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from functools import lru_cache
from pathlib import Path
from typing import Protocol

from backend.frontend_build import (
    _FRONTEND_BUILD_BYPASS_ENV,
    frontend_server_build_status,
)
from backend.payload_types import (
    RawJsonDocument,
    ResetControlRequestPayload,
    SimulationStatePayload,
    TopologyPayload,
)
from tests.typed_payloads import require_simulation_state_payload, require_topology_payload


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


def _resolve_npm_executable() -> str:
    if sys.platform == "win32":
        return shutil.which("npm.cmd") or shutil.which("npm") or "npm.cmd"
    return shutil.which("npm") or "npm"


@lru_cache(maxsize=4)
def ensure_current_frontend_server_build(root_path: str, static_folder: str) -> None:
    # CI jobs that download a prebuilt frontend dist set ALLOW_STALE_FRONTEND_BUILD=1
    # because they don't `npm ci` and so can't rebuild on-the-fly. Honour the same
    # bypass that backend.frontend_build.require_current_frontend_server_build does.
    if str(os.environ.get(_FRONTEND_BUILD_BYPASS_ENV, "")).strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }:
        return
    root = Path(root_path)
    status = frontend_server_build_status(root, static_folder)
    if bool(status.get("buildCurrent")):
        return
    command = [_resolve_npm_executable(), "run", "build:frontend"]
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
            "Frontend build refresh failed while preparing server-backed browser tests. "
            "Run `npm run build:frontend` manually and fix the build error if it persists."
            f"{stdout}{stderr}"
        )
    refreshed_status = frontend_server_build_status(root, static_folder)
    if bool(refreshed_status.get("buildCurrent")):
        return
    reason = str(refreshed_status.get("reason") or "frontend build is stale")
    raise RuntimeError(
        "Frontend build refresh completed, but the server bundle is still not current: "
        f"{reason}. Run `npm run build:frontend` manually and inspect `static/dist/`."
    )


def cleanup_temporary_directory(
    tempdir: tempfile.TemporaryDirectory[str], *, retries: int = 20, delay_seconds: float = 0.1
) -> None:
    last_error: PermissionError | None = None
    for attempt in range(retries):
        try:
            tempdir.cleanup()
            return
        except PermissionError as exc:
            last_error = exc
            if attempt == retries - 1:
                raise
            time.sleep(delay_seconds)
    if last_error is not None:
        raise last_error


class JsonApiClient:
    def __init__(self, base_url: str, *, session_id: str | None = None) -> None:
        self.base_url = base_url.rstrip("/")
        self.session_id = session_id

    def with_session(self, session_id: str | None) -> "JsonApiClient":
        return JsonApiClient(self.base_url, session_id=session_id)

    def _session_path(self, path: str) -> str:
        if self.session_id is None:
            return path
        if not path.startswith("/api/"):
            return path
        return f"/api/sessions/{self.session_id}{path.removeprefix('/api')}"

    def request_json(
        self,
        path: str,
        method: str = "GET",
        payload: ResetControlRequestPayload | None = None,
    ) -> RawJsonDocument:
        body = None if payload is None else json.dumps(payload).encode("utf-8")
        request = urllib.request.Request(
            f"{self.base_url}{self._session_path(path)}",
            data=body,
            method=method,
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else None

    def get_state(self) -> SimulationStatePayload:
        return require_simulation_state_payload(
            self.request_json("/api/state?include_topology=true"),
            context="browser support backend state",
        )

    def get_topology(self) -> TopologyPayload:
        return require_topology_payload(
            self.request_json("/api/topology"),
            context="browser support backend topology",
        )

    def reset(self, payload: ResetControlRequestPayload) -> SimulationStatePayload:
        return require_simulation_state_payload(
            self.request_json("/api/control/reset", method="POST", payload=payload),
            context="browser support backend reset response",
        )


class AppServer:
    def __init__(self) -> None:
        self.root = Path(__file__).resolve().parents[2]
        self.port = find_available_port()
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.instance_dir = tempfile.TemporaryDirectory(prefix="cellular-automaton-instance-")
        self.process = HostProcess("Server", "server")
        self.client = JsonApiClient(self.base_url)

    def start(self) -> None:
        if self.process.running:
            return
        ensure_current_frontend_server_build(str(self.root), str(self.root / "static"))
        self.process.start(
            [sys.executable, "app.py"],
            base_url=self.base_url,
            cwd=self.root,
            env={
                **os.environ,
                "PORT": str(self.port),
                "APP_INSTANCE_PATH": self.instance_dir.name,
            },
        )

    def stop(self) -> None:
        self.process.stop()

    def restart(self) -> None:
        self.stop()
        self.start()

    def close(self) -> None:
        self.process.close()
        cleanup_temporary_directory(self.instance_dir)
