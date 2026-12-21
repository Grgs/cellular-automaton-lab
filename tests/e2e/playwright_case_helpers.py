from __future__ import annotations

import sys
from contextlib import AbstractContextManager
from pathlib import Path
from typing import Any, ClassVar, Protocol, cast

from playwright.sync_api import Response, ViewportSize, expect

try:
    from tests.e2e.browser_support.bootstrap import WaitUntilState
    from tests.e2e.support_runtime_host import BrowserRuntimeHost
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tests.e2e.browser_support.bootstrap import WaitUntilState
    from tests.e2e.support_runtime_host import BrowserRuntimeHost

# A page of the site's own origin that is not the app, so a test can set up
# storage before the app first reads it.
BLANK_PAGE_PATH = "/__e2e_blank__"


class SharedUiFlowCase(Protocol):
    page_viewport: ClassVar[ViewportSize | None]
    page: Any
    context: Any
    host: BrowserRuntimeHost
    console_messages: list[str]

    def goto_page(
        self,
        url: str,
        *,
        wait_until: WaitUntilState | None = None,
        timeout: float | None = None,
    ) -> Response | None: ...

    def reload_page(
        self,
        *,
        wait_until: WaitUntilState | None = None,
        timeout: float | None = None,
    ) -> Response | None: ...

    def subTest(self, msg: Any = None, **params: Any) -> AbstractContextManager[None]: ...
    def assertEqual(self, first: Any, second: Any, msg: str | None = None) -> None: ...
    def assertNotEqual(self, first: Any, second: Any, msg: str | None = None) -> None: ...
    def assertTrue(self, expr: Any, msg: str | None = None) -> None: ...
    def assertGreater(self, first: Any, second: Any, msg: str | None = None) -> None: ...
    def assertGreaterEqual(self, first: Any, second: Any, msg: str | None = None) -> None: ...
    def assertLessEqual(self, first: Any, second: Any, msg: str | None = None) -> None: ...


class SharedUiFlowHelpers:
    def _case(self) -> SharedUiFlowCase:
        return cast(SharedUiFlowCase, self)

    def initialize_shared_ui_flow(self) -> None:
        """Start each test on the site's origin with the app not yet loaded."""
        case = self._case()
        case.context.route(
            f"{case.host.base_url}{BLANK_PAGE_PATH}",
            lambda route: route.fulfill(
                status=200, content_type="text/html", body="<!doctype html><title>blank</title>"
            ),
        )
        case.page.goto(f"{case.host.base_url}{BLANK_PAGE_PATH}", wait_until="load")

    def _mark_compare_demo_seen(self) -> None:
        # Pre-seed the first-visit flag so opening the wall does not autoplay
        # the featured demo.
        case = self._case()
        case.page.evaluate(
            """() => {
                const key = "cellular-automaton-lab.compare.v1";
                let state = { runs: [], tilingSets: [] };
                try {
                    state = JSON.parse(window.localStorage.getItem(key)) || state;
                } catch {
                    // Fall back to the empty state for malformed payloads.
                }
                state.demoSeenAt = state.demoSeenAt || Date.now();
                window.localStorage.setItem(key, JSON.stringify(state));
            }"""
        )

    def _expect(self, selector: str) -> Any:
        case = self._case()
        return cast(Any, expect(case.page.locator(selector)))
