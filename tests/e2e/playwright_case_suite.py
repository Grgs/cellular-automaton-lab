from __future__ import annotations

import base64
import json
import math
import re
import sys
import unittest
from pathlib import Path
from typing import Any, ClassVar, cast

from playwright.sync_api import ViewportSize, expect

try:
    from backend.rules import RuleRegistry
    from tests.e2e.browser_support.bootstrap import BrowserAppTestCase
    from tests.e2e.playwright_case_helpers import SharedUiFlowHelpers
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from backend.rules import RuleRegistry
    from tests.e2e.browser_support.bootstrap import BrowserAppTestCase
    from tests.e2e.playwright_case_helpers import SharedUiFlowHelpers


def _encode_compare_run_fragment(config: dict[str, object]) -> str:
    """Mirror compare-run-link.ts encodeCompareRunFragment: run=v1.<base64url(JSON)>."""
    payload = base64.urlsafe_b64encode(json.dumps(config).encode("utf-8")).decode("ascii")
    return f"run=v1.{payload.rstrip('=')}"


class SharedUiFlowMixin(SharedUiFlowHelpers):
    def _select_compare_board(self, index: int) -> None:
        case = self._case()
        board = case.page.locator(".compare-filmstrip-board").nth(index)
        board.locator(".compare-filmstrip-board-chrome").press("Enter")
        expect(board).to_have_class(re.compile(r"\bis-selected\b"))

    def _open_from_more(self, label: str, *, keyboard: bool = False) -> None:
        """Open Setup or the Inspector from the wall bar's More menu."""
        case = self._case()
        toggle = case.page.locator(".compare-more-toggle")
        item = case.page.locator(f'.compare-more-items [aria-label="{label}"]')
        if keyboard:
            toggle.press("Enter")
            item.press("Enter")
        else:
            toggle.click()
            item.click()

    def _empty_cell(self, index: int) -> Any:
        """A dead cell that can be clicked: the window shows only part of the patch."""
        case = self._case()
        board = case.page.locator(".compare-filmstrip-board").nth(index)
        cell_id = board.evaluate(
            """board => [...board.querySelectorAll("polygon[data-cell-id]:not(.is-live)")]
                .find(cell => {
                    const box = cell.getBoundingClientRect();
                    return document.elementFromPoint(
                        box.x + box.width / 2, box.y + box.height / 2
                    ) === cell;
                })?.dataset.cellId"""
        )
        assert isinstance(cell_id, str)
        return board.locator(f'[data-cell-id="{cell_id}"]')

    def _open_wall(self, route: str = "") -> None:
        """Open the app, without the first visit's demo, after the test's own setup."""
        case = self._case()
        self._mark_compare_demo_seen()
        case.goto_page(f"{case.host.base_url}/{route}", wait_until="load")

    def _open_wall_at_rest(self) -> None:
        """Show the default wall, paused, so paintings land on a known generation."""
        case = self._case()
        self._open_wall()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        case.page.click('.compare-filmstrip-btn[title="Back to the seed"]')
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")

    def _board_cells(self, index: int) -> list[str]:
        """The non-dead cells one board shows, with their states."""
        case = self._case()
        cells: list[str] = (
            case.page.locator(".compare-filmstrip-board")
            .nth(index)
            .locator("polygon.is-live")
            .evaluate_all(
                "cells => cells.map(cell => `${cell.dataset.cellId} ${cell.dataset.state}`)"
            )
        )
        return cells

    def _drawn_color(self, cell: Any) -> str:
        """The color the board's canvas shows in the middle of a cell."""
        color: str = cell.evaluate(
            """cell => {
                const box = cell.getBoundingClientRect();
                const canvas = cell.closest(".compare-filmstrip-slot").querySelector("canvas");
                const area = canvas.getBoundingClientRect();
                const [r, g, b] = canvas.getContext("2d").getImageData(
                    (box.x + box.width / 2 - area.x) * canvas.width / area.width,
                    (box.y + box.height / 2 - area.y) * canvas.height / area.height, 1, 1
                ).data;
                return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
            }"""
        )
        return color

    def _expect_clean_console(self) -> None:
        case = self._case()
        unexpected = [
            message
            for message in case.console_messages
            if message.startswith(("[console:error]", "[pageerror]"))
        ]
        case.assertEqual(unexpected, [])

    def _remove_selected_compare_board(self, index: int) -> None:
        case = self._case()
        self._select_compare_board(index)
        remove = case.page.locator(".compare-inspector-remove")
        expect(remove).to_be_visible()
        expect(remove).to_be_enabled(timeout=60_000)
        remove.click()

    def test_theme_follows_the_os_scheme_until_one_is_chosen(self) -> None:
        case = self._case()
        self._open_wall()
        storage_key = str(
            case.page.evaluate(
                """() => window.APP_DEFAULTS?.theme?.storage_key ||
                    'cellular-automaton-theme'"""
            )
        )
        case.page.evaluate("(key) => window.localStorage.removeItem(key)", storage_key)

        case.page.emulate_media(color_scheme="light")
        self._expect("html").to_have_attribute("data-theme", "light")

        case.page.emulate_media(color_scheme="dark")
        self._expect("html").to_have_attribute("data-theme", "dark")
        case.reload_page(wait_until="load")
        self._expect("html").to_have_attribute("data-theme", "dark")

        case.page.click("#shell-menu-toggle")
        case.page.click("#shell-preferences-btn")
        case.page.get_by_role("radio", name="Light").check()
        self._expect("html").to_have_attribute("data-theme", "light")
        case.assertEqual(
            case.page.evaluate("(key) => window.localStorage.getItem(key)", storage_key),
            "light",
        )
        case.page.click("#shell-preferences-close")

        case.page.emulate_media(color_scheme="dark")
        self._expect("html").to_have_attribute("data-theme", "light")

    def test_shell_menu_navigates_and_exposes_workspace_actions(self) -> None:
        case = self._case()
        case.page.set_viewport_size({"width": 1280, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 800])
        case.page.emulate_media(color_scheme="light")
        self._open_wall("#/lab")
        storage_key = "cellular-automaton-theme"
        self._expect("#shell-workspace-status").to_have_text("Lab editor")
        expect(case.page.locator(".shell-route-switcher")).to_be_visible()
        self._expect("#open-lab-btn").to_have_attribute("aria-current", "page")

        menu = case.page.locator("#shell-menu-panel")
        menu_toggle = case.page.get_by_role("button", name="Open app menu")
        expect(menu_toggle).to_be_visible()
        menu_toggle.focus()
        menu_toggle.press("Enter")
        expect(menu_toggle).to_have_attribute("aria-expanded", "true")
        expect(menu).to_be_visible()
        expect(case.page.locator(".shell-menu-navigation")).not_to_be_visible()
        expect(case.page.get_by_role("button", name="Preferences", exact=True)).to_be_visible()

        menu_toggle.press("Escape")
        expect(menu).not_to_be_visible()
        case.assertEqual(
            case.page.evaluate("() => document.activeElement?.id"),
            "shell-menu-toggle",
        )

        case.page.locator("#wall-view-btn").press("Enter")
        case.page.wait_for_function("() => window.location.hash === ''")
        self._expect(".wall-page").to_be_visible()
        self._expect("#shell-workspace-status").to_have_text("Compare workspace")
        self._expect("#wall-view-btn").to_have_attribute("aria-current", "page")

        menu_toggle.click()
        expect(menu).to_be_visible()
        expect(case.page.locator("#shell-menu-compare-actions")).to_be_visible()
        expect(case.page.locator("#shell-menu-lab-actions")).not_to_be_visible()
        desktop_menu_rect = case.page.locator("#shell-menu-panel").bounding_box()
        if desktop_menu_rect is None:
            raise AssertionError("desktop app menu rectangle was unavailable")
        case.assertGreaterEqual(desktop_menu_rect["x"], 0)
        case.assertLessEqual(
            desktop_menu_rect["x"] + desktop_menu_rect["width"],
            1280,
        )
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            1280,
        )

        case.page.click("#shell-menu-compare-wall")
        setup_sheet = case.page.locator(".compare-config-sheet")
        expect(setup_sheet).to_have_class(re.compile(r"\bis-open\b"))
        expect(case.page.locator("#compare-config-panel-tilings")).to_be_visible()

        menu_toggle.click()
        case.page.click("#shell-menu-compare-rule")
        expect(case.page.get_by_label("Comparison rule")).to_be_focused()

        menu_toggle.click()
        case.page.locator(".wall-brand").click()
        expect(menu).not_to_be_visible()

        def theme_colors() -> dict[str, dict[str, str]]:
            colors = case.page.evaluate(
                """() => Object.fromEntries(
                    Object.entries({
                        shell: "#shell-header",
                        wall: ".wall-page",
                        setup: ".compare-setup-sidebar",
                        inspector: ".compare-inspector",
                        dock: ".compare-dock",
                        field: "input.compare-field",
                        menu: "#shell-menu-panel",
                    }).map(([name, selector]) => {
                        const node = document.querySelector(selector);
                        if (!(node instanceof HTMLElement)) {
                            throw new Error(`Missing theme surface: ${selector}`);
                        }
                        const style = getComputedStyle(node);
                        return [name, {
                            background: style.backgroundColor,
                            color: style.color,
                            border: style.borderColor,
                        }];
                    })
                )"""
            )
            if not isinstance(colors, dict):
                raise AssertionError(f"invalid theme color snapshot: {colors!r}")
            return cast(dict[str, dict[str, str]], colors)

        light_colors = theme_colors()
        menu_toggle.click()
        case.page.click("#shell-preferences-btn")
        preferences = case.page.get_by_role("dialog", name="Preferences")
        expect(preferences).to_be_visible()
        case.page.get_by_role("radio", name="Dark").check()
        self._expect("html").to_have_attribute("data-theme", "dark")
        case.assertEqual(
            case.page.evaluate("(key) => window.localStorage.getItem(key)", storage_key),
            "dark",
        )
        dark_colors = theme_colors()
        for surface in ("shell", "wall", "setup", "inspector", "dock", "field", "menu"):
            with case.subTest(theme_surface=surface):
                case.assertNotEqual(
                    light_colors[surface]["background"],
                    dark_colors[surface]["background"],
                )
                case.assertNotEqual(
                    light_colors[surface]["color"],
                    dark_colors[surface]["color"],
                )

        case.page.set_viewport_size({"width": 390, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [390, 800])
        case.page.keyboard.press("Escape")
        expect(preferences).not_to_be_visible()
        case.assertEqual(
            case.page.evaluate("() => document.activeElement?.id"),
            "shell-menu-toggle",
        )
        expect(case.page.locator(".shell-route-switcher")).not_to_be_visible()
        menu_toggle.click()
        expect(case.page.locator(".shell-menu-navigation")).to_be_visible()
        mobile_menu_rect = case.page.locator("#shell-menu-panel").bounding_box()
        if mobile_menu_rect is None:
            raise AssertionError("mobile app menu rectangle was unavailable")
        case.assertGreaterEqual(mobile_menu_rect["x"], 0)
        case.assertLessEqual(
            mobile_menu_rect["x"] + mobile_menu_rect["width"],
            390,
        )
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            390,
        )
        case.page.locator("#shell-menu-lab").press("Enter")
        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        menu_toggle.click()
        expect(case.page.locator("#shell-menu-lab-actions")).to_be_visible()
        expect(case.page.locator("#shell-menu-compare-actions")).not_to_be_visible()
        case.page.click("#shell-menu-lab-rule")
        expect(case.page.get_by_label("Comparison rule")).to_be_focused()
        # The Lab's own Escape shortcut must not keep an untouched dialog open.
        menu_toggle.click()
        case.page.click("#shell-preferences-btn")
        expect(preferences).to_be_visible()
        case.page.keyboard.press("Escape")
        expect(preferences).not_to_be_visible()
        menu_toggle.click()
        case.page.locator("#shell-menu-compare").press("Enter")
        case.page.wait_for_function("() => window.location.hash === ''")
        self._expect(".wall-page").to_be_visible()

        menu_toggle.click()
        case.page.click("#shell-preferences-btn")
        expect(preferences).to_be_visible()
        case.page.emulate_media(color_scheme="light")
        case.page.get_by_role("radio", name="Follow System").check()
        self._expect("html").to_have_attribute("data-theme", "light")
        case.assertEqual(
            case.page.evaluate("(key) => window.localStorage.getItem(key)", storage_key),
            None,
        )
        case.page.click("#shell-preferences-close")
        expect(preferences).not_to_be_visible()

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_bar_edits_the_run_at_both_widths(self) -> None:
        case = self._case()
        case.page.set_viewport_size({"width": 1280, "height": 800})
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        bar = case.page.locator(".wall-page .compare-dock")
        caption = case.page.locator(".wall-page .compare-caption")
        rule = case.page.locator('select[aria-label="Comparison rule"]')
        seed = case.page.locator('select[aria-label="Comparison seed"]')
        more = case.page.locator(".compare-more-toggle")
        state = case.page.locator(".compare-setup-state")
        update = case.page.locator(".compare-setup-run")
        expect(caption.locator('select[aria-label="Comparison rule"]')).to_have_count(1)
        expect(caption.locator('select[aria-label="Comparison seed"]')).to_have_count(1)
        expect(rule).to_have_count(1)
        expect(seed).to_have_count(1)
        expect(update).not_to_be_visible()

        all_tilings = caption.get_by_role("button", name="All tilings")
        all_tilings.click()
        self._expect(".compare-atlas").to_be_visible()
        case.page.keyboard.press("Escape")
        self._expect(".compare-atlas").not_to_be_visible()
        expect(all_tilings).to_be_focused()

        # More holds the surfaces used less often. Escape and a click elsewhere close it.
        items = case.page.locator(".compare-more-items")
        expect(items).not_to_be_visible()
        more.click()
        expect(items.get_by_role("button")).to_have_count(2)
        case.page.keyboard.press("Escape")
        expect(items).not_to_be_visible()
        expect(more).to_be_focused()
        more.click()
        case.page.mouse.click(640, 5)
        expect(items).not_to_be_visible()

        # A choice in the bar rebuilds the wall by itself; Setup shows how far it is.
        self._open_from_more("Configure the run")
        expect(state).to_have_text("Current")
        expect(update).to_have_text("Up to date")
        expect(update).to_be_disabled()
        rule.select_option("highlife")
        expect(state).to_have_text("Current", timeout=60_000)
        expect(update).to_have_text("Up to date")
        case.page.click(".compare-config-sheet-close")

        # Drawing a seed needs room, so that choice opens Setup.
        seed.select_option("")
        expect(case.page.locator("#compare-config-panel-setup")).to_be_visible()
        expect(state).to_have_text("Current", timeout=60_000)
        case.page.click(".compare-config-sheet-close")

        case.page.click("#open-lab-btn")
        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.click("#wall-view-btn")
        self._expect(".wall-page").to_be_visible()
        expect(rule).to_have_count(1)
        expect(rule).to_have_value("highlife")
        expect(seed).to_have_value("")

        def bar_colors() -> list[str]:
            return cast(
                list[str],
                bar.evaluate(
                    """bar => [
                        getComputedStyle(bar).backgroundColor,
                        getComputedStyle(bar.querySelector("select")).color,
                    ]"""
                ),
            )

        case.page.get_by_role("button", name="Open app menu").click()
        case.page.click("#shell-preferences-btn")
        case.page.get_by_role("radio", name="Light").check()
        self._expect("html").to_have_attribute("data-theme", "light")
        light_colors = bar_colors()
        case.page.get_by_role("radio", name="Dark").check()
        self._expect("html").to_have_attribute("data-theme", "dark")
        for light, dark in zip(light_colors, bar_colors(), strict=True):
            case.assertNotEqual(light, dark)
        case.page.click("#shell-preferences-close")

        # Every control stays on a phone, whole and within the screen.
        case.page.set_viewport_size({"width": 390, "height": 800})
        for control in (
            rule,
            seed,
            more,
            caption.locator(".compare-tilings-open"),
            caption.locator(".compare-filmstrip-add"),
            caption.locator('[aria-label="Copy run link"]'),
            bar.locator(".compare-filmstrip-scrubber"),
        ):
            expect(control).to_be_visible()
            box = control.bounding_box()
            assert box is not None
            case.assertGreaterEqual(box["x"], 0)
            case.assertLessEqual(box["x"] + box["width"], 390)
            case.assertLessEqual(box["y"] + box["height"], 800)
        more.click()
        menu_box = items.bounding_box()
        assert menu_box is not None
        case.assertGreaterEqual(menu_box["x"], 0)
        case.assertLessEqual(menu_box["x"] + menu_box["width"], 390)
        case.assertTrue(
            items.evaluate("menu => menu.scrollWidth <= menu.clientWidth"),
            "the More menu should fit its items",
        )
        case.page.keyboard.press("Escape")
        all_tilings.click()
        self._expect(".compare-atlas").to_be_visible()
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            390,
        )
        self._expect_clean_console()

    def test_compare_resizable_layout_persists_resets_and_preserves_narrow_drawers(
        self,
    ) -> None:
        case = self._case()
        layout_key = "cellular-automaton-lab.compare-layout.v1"
        case.page.set_viewport_size({"width": 1280, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 800])
        case.page.evaluate("(key) => window.localStorage.removeItem(key)", layout_key)
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        setup = case.page.locator(".compare-setup-sidebar")
        inspector = case.page.locator(".compare-inspector")
        setup_splitter = case.page.get_by_role("separator", name="Resize Setup panel")
        inspector_splitter = case.page.get_by_role("separator", name="Resize Inspector panel")
        expect(setup_splitter).not_to_be_visible()
        expect(inspector_splitter).not_to_be_visible()

        self._open_from_more("Configure the run")
        self._open_from_more("Inspect selected board")
        expect(setup).to_be_visible()
        expect(inspector).to_be_visible()
        expect(setup_splitter).to_be_visible()
        expect(inspector_splitter).to_be_visible()
        expect(setup_splitter).to_have_attribute("aria-orientation", "vertical")
        expect(setup_splitter).to_have_attribute("aria-valuemin", "220")
        expect(setup_splitter).to_have_attribute("aria-valuemax", "420")
        expect(setup_splitter).to_have_attribute("aria-valuenow", "250")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "270")

        # Exercise a full pointer sequence against the rendered hit target.
        setup_box = setup_splitter.bounding_box()
        if setup_box is None:
            raise AssertionError("Setup splitter rectangle was unavailable")
        pointer_y = setup_box["y"] + setup_box["height"] / 2
        pointer_x = setup_box["x"] + setup_box["width"] / 2
        case.page.mouse.move(pointer_x, pointer_y)
        case.page.mouse.down()
        case.page.mouse.move(pointer_x + 60, pointer_y, steps=4)
        case.page.mouse.up()
        expect(setup_splitter).to_have_attribute("aria-valuenow", "310")

        # Setup grows rightward; Inspector grows leftward. Shift modifies the
        # normal 10px step to 40px, while Home/End select truthful limits.
        setup_splitter.focus()
        setup_splitter.press("ArrowRight")
        expect(setup_splitter).to_have_attribute("aria-valuenow", "320")
        setup_splitter.press("Shift+ArrowLeft")
        expect(setup_splitter).to_have_attribute("aria-valuenow", "280")
        setup_splitter.press("Home")
        expect(setup_splitter).to_have_attribute("aria-valuenow", "220")
        setup_splitter.press("End")
        expect(setup_splitter).to_have_attribute("aria-valuenow", "420")

        inspector_splitter.focus()
        inspector_splitter.press("ArrowLeft")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "280")
        inspector_splitter.press("Shift+ArrowRight")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "240")
        inspector_splitter.press("Home")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "240")
        inspector_splitter.press("End")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "440")
        expect(setup_splitter).to_have_attribute("aria-valuemax", "420")

        wall_width = case.page.locator(".compare-wall-workspace").bounding_box()
        if wall_width is None:
            raise AssertionError("Compare wall rectangle was unavailable")
        case.assertGreaterEqual(wall_width["width"], 400)

        stored_before_reload = case.page.evaluate(
            "(key) => window.localStorage.getItem(key)", layout_key
        )
        if not isinstance(stored_before_reload, str):
            raise AssertionError(f"invalid stored Compare layout: {stored_before_reload!r}")
        case.reload_page(wait_until="load")
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 800])
        self._expect(".wall-page").to_be_visible()
        setup = case.page.locator(".compare-setup-sidebar")
        inspector = case.page.locator(".compare-inspector")
        setup_splitter = case.page.get_by_role("separator", name="Resize Setup panel")
        inspector_splitter = case.page.get_by_role("separator", name="Resize Inspector panel")
        expect(setup).to_be_visible()
        expect(inspector).to_be_visible()
        expect(setup_splitter).to_have_attribute("aria-valuenow", "420")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "440")
        case.assertEqual(
            case.page.evaluate("(key) => window.localStorage.getItem(key)", layout_key),
            stored_before_reload,
        )

        # The splitter states follow both themes and survive the existing
        # Compare -> Lab -> Compare route round trip.
        menu_toggle = case.page.get_by_role("button", name="Open app menu")
        menu_toggle.click()
        case.page.click("#shell-preferences-btn")
        preferences = case.page.get_by_role("dialog", name="Preferences")
        expect(preferences).to_be_visible()
        case.page.get_by_role("radio", name="Light").check()
        light_splitter_color = setup_splitter.evaluate(
            "(node) => getComputedStyle(node).backgroundColor"
        )
        case.page.get_by_role("radio", name="Dark").check()
        dark_splitter_color = setup_splitter.evaluate(
            "(node) => getComputedStyle(node).backgroundColor"
        )
        case.assertNotEqual(light_splitter_color, dark_splitter_color)
        case.page.click("#shell-preferences-close")
        case.page.click("#open-lab-btn")
        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.click("#wall-view-btn")
        self._expect(".wall-page").to_be_visible()
        expect(setup_splitter).to_have_attribute("aria-valuenow", "420")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "440")

        # Global Preferences resets only this layout and applies immediately.
        menu_toggle.click()
        case.page.click("#shell-preferences-btn")
        case.page.get_by_role("button", name="Reset Compare layout").click()
        self._expect("#shell-preferences-compare-layout-status").to_have_text(
            "Compare layout reset."
        )
        case.assertEqual(
            case.page.evaluate("(key) => window.localStorage.getItem(key)", layout_key),
            None,
        )
        expect(setup).not_to_be_visible()
        expect(inspector).not_to_be_visible()
        expect(setup_splitter).not_to_be_visible()
        expect(inspector_splitter).not_to_be_visible()
        case.page.click("#shell-preferences-close")

        # Store a fresh desktop layout, then prove that narrow overlay activity
        # is exclusive and does not mutate it.
        self._open_from_more("Configure the run")
        self._open_from_more("Inspect selected board")
        setup_splitter.press("ArrowRight")
        inspector_splitter.press("ArrowLeft")
        desktop_layout = case.page.evaluate("(key) => window.localStorage.getItem(key)", layout_key)
        if not isinstance(desktop_layout, str):
            raise AssertionError(f"invalid stored desktop Compare layout: {desktop_layout!r}")

        case.page.set_viewport_size({"width": 390, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [390, 800])
        expect(setup_splitter).not_to_be_visible()
        expect(inspector_splitter).not_to_be_visible()
        expect(setup).not_to_be_visible()
        expect(inspector).not_to_be_visible()

        self._open_from_more("Configure the run")
        expect(setup).to_be_visible()
        expect(inspector).not_to_be_visible()
        # The open overlay intentionally blocks pointer input to the dock; use
        # the keyboard path to exercise the controller's exclusive handoff.
        self._open_from_more("Inspect selected board", keyboard=True)
        expect(setup).not_to_be_visible()
        expect(inspector).to_be_visible()
        case.page.get_by_role("button", name="Close inspector").click()
        expect(inspector).not_to_be_visible()
        case.assertEqual(
            case.page.evaluate("(key) => window.localStorage.getItem(key)", layout_key),
            desktop_layout,
        )
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            390,
        )

        case.page.set_viewport_size({"width": 1280, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 800])
        expect(setup).to_be_visible()
        expect(inspector).to_be_visible()
        expect(setup_splitter).to_have_attribute("aria-valuenow", "260")
        expect(inspector_splitter).to_have_attribute("aria-valuenow", "280")
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            1280,
        )

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_compare_tabs_and_selected_actions_preserve_order_focus_and_toolbelt(
        self,
    ) -> None:
        case = self._case()
        case.page.set_viewport_size({"width": 1280, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 800])
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        self._open_from_more("Configure the run")
        tablist = case.page.get_by_role("tablist", name="Configuration views")
        expect(tablist).to_be_visible()
        expect(tablist).to_have_attribute("aria-orientation", "horizontal")
        tabs = {
            name: case.page.get_by_role("tab", name=name, exact=True)
            for name in ("Setup", "Tilings", "Help", "Saved")
        }
        expect(tabs["Setup"]).to_have_attribute("aria-selected", "true")
        expect(tabs["Setup"]).to_have_attribute("tabindex", "0")
        for name in ("Tilings", "Help", "Saved"):
            expect(tabs[name]).to_have_attribute("aria-selected", "false")
            expect(tabs[name]).to_have_attribute("tabindex", "-1")

        tab_rects = tablist.locator('[role="tab"]').evaluate_all(
            """tabs => tabs.map((tab) => {
                const rect = tab.getBoundingClientRect();
                return { left: rect.left, right: rect.right };
            })"""
        )
        for previous, following in zip(tab_rects, tab_rects[1:], strict=False):
            case.assertLessEqual(abs(float(previous["right"]) - float(following["left"])), 1.5)

        tabs["Setup"].focus()
        tabs["Setup"].press("ArrowRight")
        expect(tabs["Tilings"]).to_be_focused()
        expect(tabs["Tilings"]).to_have_attribute("aria-selected", "true")
        expect(case.page.get_by_role("tabpanel", name="Tilings")).to_be_visible()
        tabs["Tilings"].press("ArrowRight")
        expect(tabs["Help"]).to_be_focused()
        expect(case.page.get_by_role("tabpanel", name="Help")).to_be_visible()
        tabs["Help"].press("End")
        expect(tabs["Saved"]).to_be_focused()
        expect(case.page.get_by_role("tabpanel", name="Saved")).to_be_visible()
        tabs["Saved"].press("Home")
        expect(tabs["Setup"]).to_be_focused()
        tabs["Setup"].press("ArrowLeft")
        expect(tabs["Saved"]).to_be_focused()

        def selected_tab_colors() -> list[str]:
            return cast(
                list[str],
                tabs["Saved"].evaluate(
                    """selected => {
                        const other = selected.parentElement?.querySelector(
                            '[role="tab"]:not([aria-selected="true"])'
                        );
                        if (!(other instanceof HTMLElement)) {
                            throw new Error("missing unselected Compare tab");
                        }
                        const selectedStyle = getComputedStyle(selected);
                        const otherStyle = getComputedStyle(other);
                        return [
                            selectedStyle.backgroundColor,
                            selectedStyle.borderBottomColor,
                            selectedStyle.boxShadow,
                            otherStyle.backgroundColor,
                            otherStyle.borderBottomColor,
                        ];
                    }"""
                ),
            )

        menu_toggle = case.page.get_by_role("button", name="Open app menu")
        menu_toggle.click()
        case.page.get_by_role("button", name="Preferences", exact=True).click()
        case.page.get_by_role("radio", name="Light").check()
        self._expect("html").to_have_attribute("data-theme", "light")
        light_tab_colors = selected_tab_colors()
        case.page.get_by_role("radio", name="Dark").check()
        self._expect("html").to_have_attribute("data-theme", "dark")
        dark_tab_colors = selected_tab_colors()
        case.assertNotEqual(light_tab_colors[0], light_tab_colors[3])
        case.assertNotEqual(dark_tab_colors[0], dark_tab_colors[3])
        case.page.get_by_role("button", name="Close preferences").click()
        case.page.get_by_role("button", name="Close configuration").click()

        labels_before = case.page.locator(".compare-filmstrip-label").all_text_contents()
        case.assertEqual(case.page.locator(".compare-filmstrip-remove").count(), 0)
        self._select_compare_board(1)
        selected_name = labels_before[1]
        toolbelt = case.page.locator(".compare-hero-toolbelt")
        expect(toolbelt).to_be_visible()
        case.page.evaluate(
            """() => {
                window.__phase4Toolbelt = document.querySelector('.compare-hero-toolbelt');
            }"""
        )
        replace_selected = case.page.locator(".compare-inspector-replace")
        remove_selected = case.page.locator(".compare-inspector-remove")
        expect(replace_selected).to_have_text("Replace")
        expect(remove_selected).to_have_text("Remove")
        expect(replace_selected).to_have_attribute(
            "aria-label", re.compile(re.escape(selected_name))
        )
        expect(remove_selected).to_have_attribute(
            "aria-label", re.compile(re.escape(selected_name))
        )

        replace_selected.click()
        search = case.page.locator(".compare-board-tiling-picker-search")
        expect(search).to_be_focused()
        disabled_reasons = case.page.locator(".compare-board-tiling-choice:disabled").evaluate_all(
            "choices => choices.map((choice) => choice.title)"
        )
        case.assertTrue(
            any(
                "current tiling" in reason or "already on the wall" in reason
                for reason in disabled_reasons
            )
        )
        replacement = case.page.locator(".compare-board-tiling-choice:not(:disabled)").first
        replacement_name = replacement.locator(
            ".compare-board-tiling-choice-copy > span"
        ).inner_text()
        search.fill(replacement_name)
        replacement = case.page.locator(".compare-board-tiling-choice:not(:disabled)").first
        replacement.click()
        expected_after_replace = list(labels_before)
        expected_after_replace[1] = replacement_name
        expect(case.page.locator(".compare-setup-run")).to_have_text("Up to date", timeout=60_000)
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(),
            expected_after_replace,
        )
        expect(
            case.page.locator(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
        ).to_have_text(replacement_name)
        case.assertTrue("focus=" in case.page.evaluate("() => window.location.hash"))
        case.assertTrue(
            case.page.evaluate(
                """() => window.__phase4Toolbelt ===
                    document.querySelector('.compare-hero-toolbelt') &&
                    document.querySelector('.compare-hero-toolbelt')?.isConnected === true"""
            )
        )

        remove_selected.click()
        self._expect(".compare-filmstrip-board").to_have_count(3, timeout=60_000)
        expected_after_remove = [
            expected_after_replace[0],
            expected_after_replace[2],
            expected_after_replace[3],
        ]
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(),
            expected_after_remove,
        )
        case.assertTrue("focus=" not in case.page.evaluate("() => window.location.hash"))
        expect(
            case.page.locator(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
        ).to_have_text(expected_after_remove[1])

        # The nearest survivor remains selected, so one more activation from the
        # Inspector removes it without a separate per-board action.
        self._open_from_more("Inspect selected board")
        remove_selected.click()
        self._expect(".compare-filmstrip-board").to_have_count(2, timeout=60_000)
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(),
            [expected_after_remove[0], expected_after_remove[2]],
        )
        expect(remove_selected).to_be_visible()

        # One persistent node moves under the enlarged board and back to Inspector,
        # retaining its visible action labels and current target.
        self._select_compare_board(0)
        case.assertTrue(
            case.page.evaluate(
                """() => window.__phase4Toolbelt === document.querySelector(
                    '.compare-hero-tools > .compare-hero-toolbelt'
                )"""
            )
        )
        expect(toolbelt).to_contain_text("Replace")
        expect(toolbelt).to_contain_text("Remove")
        case.page.locator(".compare-hero-back").click()
        case.assertTrue(
            case.page.evaluate(
                """() => window.__phase4Toolbelt === document.querySelector(
                    '.compare-inspector-body > .compare-hero-toolbelt'
                )"""
            )
        )

        # Compare -> Lab -> Compare keeps the ordered wall and selected toolbelt.
        self._select_compare_board(0)
        case.page.click("#wall-view-btn")
        case.page.click("#open-lab-btn")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.click("#wall-view-btn")
        self._expect(".wall-page").to_be_visible()
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(),
            [expected_after_remove[0], expected_after_remove[2]],
        )
        case.assertTrue(
            case.page.evaluate(
                """() => window.__phase4Toolbelt ===
                    document.querySelector('.compare-hero-toolbelt')"""
            )
        )

        case.page.set_viewport_size({"width": 390, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [390, 800])
        self._open_from_more("Configure the run")
        expect(tablist).to_be_visible()
        tabs["Saved"].focus()
        tabs["Saved"].press("Home")
        expect(tabs["Setup"]).to_be_focused()
        tabs["Setup"].press("ArrowRight")
        expect(tabs["Tilings"]).to_be_focused()
        case.page.get_by_role("button", name="Close configuration").click()
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            390,
        )
        self._select_compare_board(1)
        expect(toolbelt).to_be_visible()
        expect(remove_selected).to_be_enabled()
        case.page.locator(".compare-hero-back").click()
        case.assertTrue(
            case.page.evaluate(
                """() => window.__phase4Toolbelt ===
                    document.querySelector('.compare-hero-toolbelt') &&
                    document.querySelector('.compare-hero-toolbelt')?.isConnected === true"""
            )
        )
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            390,
        )

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_compare_wall_history_restores_membership_playback_and_shortcuts(
        self,
    ) -> None:
        case = self._case()
        case.page.set_viewport_size({"width": 1280, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 800])
        self._open_wall_at_rest()
        self._expect(".wall-page").to_be_visible()
        boards = case.page.locator(".compare-filmstrip-board")
        labels = case.page.locator(".compare-filmstrip-label")
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        initial_labels = labels.all_text_contents()

        case.page.get_by_role("button", name="Step forward one generation").click()
        expect(case.page.locator(".compare-filmstrip-counter")).to_have_text("gen 1")
        playback = case.page.locator('.compare-filmstrip-btn[title="Play / pause"]')
        playback.click()
        expect(playback).to_contain_text("Pause")
        self._select_compare_board(1)
        selected_name = initial_labels[1]
        case.page.locator(".compare-inspector-replace").click()
        replacement = case.page.locator(".compare-board-tiling-choice:not(:disabled)").first
        replacement_name = replacement.locator(
            ".compare-board-tiling-choice-copy > span"
        ).inner_text()
        replacement.click()

        history = case.page.locator(".compare-history-snackbar")
        history_action = case.page.locator(".compare-history-action")
        expected_replaced = list(initial_labels)
        expected_replaced[1] = replacement_name
        expect(case.page.locator(".compare-setup-run")).to_have_text("Up to date", timeout=60_000)
        expect(history).to_be_visible()
        expect(history).to_contain_text(f"Replace {selected_name} with {replacement_name}")
        expect(history_action).to_have_text("Undo")
        # The same run with another tiling on it: the clock carries on.
        expect(playback).to_contain_text("Pause")
        case.assertEqual(labels.all_text_contents(), expected_replaced)

        def history_colors() -> list[str]:
            return cast(
                list[str],
                history.evaluate(
                    """node => {
                        const style = getComputedStyle(node);
                        return [style.backgroundColor, style.color, style.borderColor];
                    }"""
                ),
            )

        case.page.click("#shell-menu-toggle")
        case.page.click("#shell-preferences-btn")
        case.page.get_by_role("radio", name="Light").check()
        light_history_colors = history_colors()
        case.page.get_by_role("radio", name="Dark").check()
        dark_history_colors = history_colors()
        case.assertNotEqual(light_history_colors[0], dark_history_colors[0])
        case.assertNotEqual(light_history_colors[1], dark_history_colors[1])
        case.assertNotEqual(light_history_colors[0], "rgba(0, 0, 0, 0)")
        case.assertNotEqual(dark_history_colors[0], "rgba(0, 0, 0, 0)")
        case.page.get_by_role("button", name="Close preferences").click()

        history_action.click()
        expect(history_action).to_have_text("Redo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), initial_labels)
        expect(playback).to_contain_text("Pause")
        expect(
            case.page.locator(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
        ).to_have_text(selected_name)
        case.assertTrue("focus=" in str(case.page.evaluate("() => window.location.hash")))
        playback.click()
        expect(playback).to_contain_text("Play")

        history_action.click()
        expect(history_action).to_have_text("Undo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_replaced)
        expect(playback).to_contain_text("Pause")
        expect(
            case.page.locator(".compare-filmstrip-board.is-selected .compare-filmstrip-label")
        ).to_have_text(replacement_name)

        case.page.locator(".compare-inspector-remove").click()
        expected_removed = [expected_replaced[0], *expected_replaced[2:]]
        expect(boards).to_have_count(3)
        case.assertEqual(labels.all_text_contents(), expected_removed)
        expect(history).to_contain_text(f"Remove {replacement_name}")
        history_action.click()
        expect(history_action).to_have_text("Redo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_replaced)
        history_action.click()
        expect(history_action).to_have_text("Undo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_removed)

        case.page.locator(".compare-filmstrip-add").click()
        add_choice = case.page.locator(".compare-board-tiling-choice:not(:disabled)").first
        added_name = add_choice.locator(".compare-board-tiling-choice-copy > span").inner_text()
        add_choice.click()
        expect(case.page.locator(".compare-setup-run")).to_have_text("Up to date", timeout=60_000)
        expected_added = [*expected_removed, added_name]
        case.assertEqual(labels.all_text_contents(), expected_added)
        expect(history).to_contain_text(f"Add {added_name}")

        wall_page = case.page.locator(".wall-page")
        wall_page.focus()
        case.page.keyboard.press("Control+z")
        expect(history_action).to_have_text("Redo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_removed)
        case.page.keyboard.press("Control+Shift+z")
        expect(history_action).to_have_text("Undo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_added)
        case.page.keyboard.press("Control+z")
        expect(history_action).to_have_text("Redo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_removed)
        case.page.keyboard.press("Control+y")
        expect(history_action).to_have_text("Undo", timeout=60_000)
        case.assertEqual(labels.all_text_contents(), expected_added)

        # Use the always-visible rule selector for the real-browser editor
        # check. The seed bit input lives inside a collapsed <details> region,
        # so attempting to focus it leaves focus on the wall and would
        # correctly trigger wall undo instead of exercising shortcut yielding.
        rule_select = case.page.get_by_label("Comparison rule")
        expect(rule_select).to_be_visible()
        rule_select.focus()
        case.page.keyboard.press("Control+z")
        case.assertEqual(labels.all_text_contents(), expected_added)
        case.page.evaluate(
            """() => {
                const event = new KeyboardEvent('keydown', {
                    key: 'z',
                    ctrlKey: true,
                    bubbles: true,
                    cancelable: true,
                });
                event.preventDefault();
                document.querySelector('.wall-page')?.dispatchEvent(event);
            }"""
        )
        case.assertEqual(labels.all_text_contents(), expected_added)

        self._select_compare_board(0)
        case.page.click("#wall-view-btn")
        case.page.click("#open-lab-btn")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.click("#wall-view-btn")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(0)
        case.assertEqual(labels.all_text_contents(), expected_added)
        expect(history_action).to_have_text("Undo")

        case.page.set_viewport_size({"width": 390, "height": 800})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [390, 800])
        snackbar_rect = cast(
            dict[str, float],
            history.evaluate(
                """node => {
                    const rect = node.getBoundingClientRect();
                    return {
                        left: rect.left,
                        right: rect.right,
                        top: rect.top,
                        bottom: rect.bottom,
                    };
                }"""
            ),
        )
        case.assertGreaterEqual(float(snackbar_rect["left"]), 0)
        case.assertLessEqual(float(snackbar_rect["right"]), 390)
        case.assertGreaterEqual(float(snackbar_rect["top"]), 0)
        case.assertLessEqual(
            float(snackbar_rect["bottom"]),
            case.page.get_by_role("button", name="Play / pause").evaluate(
                "button => button.getBoundingClientRect().top"
            ),
        )
        case.assertLessEqual(
            int(case.page.evaluate("() => document.documentElement.scrollWidth")),
            390,
        )

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_playback_controls_preserve_the_shared_clock_contract(self) -> None:
        case = self._case()
        self._open_wall()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        play_pause = case.page.locator('.compare-filmstrip-btn[aria-label="Play / pause"]')
        reset = case.page.locator('.compare-filmstrip-btn[title="Back to the seed"]')
        step_forward = case.page.locator(
            '.compare-filmstrip-btn[title="Step forward one generation"]'
        )
        scrubber = case.page.locator('input[aria-label="Generation"]')
        speed = case.page.locator('select[aria-label="Playback speed"]')
        counter = case.page.locator(".compare-filmstrip-counter")

        reset.click()
        expect(counter).to_have_text("gen 0")
        step_forward.click(click_count=5)
        expect(counter).to_have_text("gen 5")
        scrubber.fill("3")
        expect(counter).to_have_text("gen 3")
        speed.select_option("2")
        expect(speed).to_have_value("2")

        play_pause.click()
        expect(play_pause).to_contain_text("Pause")
        case.page.wait_for_function(
            "expected => document.querySelector('.compare-filmstrip-counter')?.textContent !== expected",
            arg="gen 3",
        )
        play_pause.click()
        expect(play_pause).to_contain_text("Play")
        reset.click()
        expect(counter).to_have_text("gen 0")

    def test_focused_wall_board_hides_its_expand_affordance(self) -> None:
        case = self._case()
        self._open_wall()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        first_board = case.page.locator(
            ".compare-filmstrip-board",
            has=case.page.locator(".compare-filmstrip-label", has_text="Trihexagonal"),
        )
        expand = first_board.locator(".compare-filmstrip-expand")
        expect(expand).to_be_visible()

        first_board.locator(".compare-filmstrip-board-chrome").click()

        expect(first_board).to_have_class(re.compile(r"\bis-hero\b"))
        expect(expand).to_be_hidden()
        toolbelt = case.page.locator(".compare-hero-tools")
        board_slot = first_board.locator(".compare-filmstrip-slot")

        for width in (390, 820, 1280):
            with case.subTest(width=width):
                case.page.set_viewport_size({"width": width, "height": 900})
                case.page.wait_for_function(
                    "([width, height]) => innerWidth === width && innerHeight === height",
                    arg=[width, 900],
                )
                geometry = cast(
                    dict[str, float],
                    case.page.evaluate(
                        """([toolbelt, boardSlot]) => {
                            const toolbeltRect = toolbelt.getBoundingClientRect();
                            const boardSlotRect = boardSlot.getBoundingClientRect();
                            return {
                                overlap:
                                    Math.min(toolbeltRect.bottom, boardSlotRect.bottom)
                                    - Math.max(toolbeltRect.top, boardSlotRect.top),
                                boardHeight: boardSlotRect.height,
                            };
                        }""",
                        [toolbelt.element_handle(), board_slot.element_handle()],
                    ),
                )
                case.assertLessEqual(geometry["overlap"], 0)
                # The tools must never squeeze the board they are there for.
                case.assertGreater(geometry["boardHeight"], 300)

    def test_wall_rerun_resets_the_focused_explainer_generation(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        case.page.locator(".compare-filmstrip-board-chrome").first.click()
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        generation = case.page.locator(
            ".compare-explainer-item",
            has=case.page.locator(".compare-explainer-key", has_text="Generation"),
        ).locator(".compare-explainer-copy")
        step_forward = case.page.locator(
            '.compare-filmstrip-btn[title="Step forward one generation"]'
        )
        for _ in range(3):
            step_forward.click()
        expect(generation).to_have_text("3")

        # Changing the seed rebuilds the wall in place while preserving focus.
        # The replacement filmstrip starts at generation zero, and the
        # explainer must render that store snapshot rather than the old player.
        self._open_from_more("Configure the run")
        seed_select = case.page.locator('select[aria-label="Comparison seed"]')
        seed_select.select_option("")
        self._expect(".compare-setup-run").to_have_text("Up to date", timeout=60_000)
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        expect(generation).to_have_text("0")
        case.assertTrue("focus=" in case.page.url)

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_space_on_lab_route_button_navigates_without_starting_playback(self) -> None:
        # Space is the native activation key for the header route button. The
        # wall's global playback shortcut must not steal it and start the clock.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        play_pause_selector = '.compare-filmstrip-btn[title="Play / pause"]'
        self._expect(play_pause_selector).to_contain_text("Play")
        lab_route = case.page.locator("#open-lab-btn")
        lab_route.focus()
        lab_route.press("Space")

        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        self._expect(play_pause_selector).to_contain_text("Play")

    def test_wall_real_keyboard_routing_and_layered_escape(self) -> None:
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        play_pause = case.page.locator('.compare-filmstrip-btn[aria-label="Play / pause"]')
        expect(play_pause).to_be_enabled()
        expect(play_pause).to_contain_text("Play")

        # Only the wall background owns global playback keys.
        case.page.locator(".wall-page").focus()
        case.page.keyboard.press("Space")
        expect(play_pause).to_contain_text("Pause")
        case.page.keyboard.press("Space")
        expect(play_pause).to_contain_text("Play")

        # Enter/Space on a board's caption owns focus, never the clock; Escape removes exactly
        # that speaker layer.
        first_board = case.page.locator(".compare-filmstrip-board-chrome").first
        first_board.focus()
        first_board.press("Enter")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        expect(play_pause).to_contain_text("Play")
        case.page.keyboard.press("Escape")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(0)

        # Search fields keep literal spaces. Escape closes the picker without
        # leaving the wall or touching playback.
        self._open_from_more("Inspect selected board")
        replace_selected = case.page.locator(".compare-inspector-replace")
        expect(replace_selected).to_have_attribute("aria-label", re.compile("Square"))
        replace_selected.press("Enter")
        picker_search = case.page.locator(".compare-board-tiling-picker-search")
        expect(picker_search).to_be_focused()
        picker_search.press("Space")
        expect(picker_search).to_have_value(" ")
        expect(play_pause).to_contain_text("Play")
        case.page.keyboard.press("Escape")
        self._expect(".compare-board-tiling-picker").to_have_count(0)

        # A focused setup field also retains Space. Layered Escape closes the
        # sheet first and speaker view second.
        first_board.focus()
        first_board.press("Space")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.set_viewport_size({"width": 820, "height": 900})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [820, 900])
        self._open_from_more("Configure the run")
        self._expect(".compare-config-sheet.is-open").to_be_visible()
        grid_size = case.page.locator(".compare-form label", has_text="Grid size").locator("input")
        grid_size.focus()
        grid_size.press("Space")
        expect(play_pause).to_contain_text("Play")
        case.page.keyboard.press("Escape")
        self._expect(".compare-config-sheet.is-open").to_have_count(0)
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.keyboard.press("Escape")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(0)

        # Native route-button activation remains native and pauses the hidden
        # wall rather than being stolen by the global transport handler.
        lab_route = case.page.locator("#open-lab-btn")
        lab_route.focus()
        lab_route.press("Space")
        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)
        case.page.locator("#wall-view-btn").press("Enter")
        self._expect(".wall-page").to_be_visible()
        expect(play_pause).to_contain_text("Play")

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_painting_changes_one_board_until_it_rejoins(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        boards = case.page.locator(".compare-filmstrip-board")
        shared = [self._board_cells(index) for index in range(4)]

        self._empty_cell(0).click()
        expect(boards.first).to_have_class(re.compile(r"\bis-painted\b"))
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(1)
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(0)
        painted = self._board_cells(0)
        case.assertEqual(len(painted), len(shared[0]) + 1)
        case.assertEqual([self._board_cells(index) for index in (1, 2, 3)], shared[1:])

        step_forward = case.page.get_by_role("button", name="Step forward one generation")
        step_forward.click(click_count=14)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 14")
        case.page.click('.compare-filmstrip-btn[title="Back to the seed"]')
        case.assertEqual(self._board_cells(0), painted)

        # Enlarging and leaving the board keeps it painted, as does the Lab.
        self._select_compare_board(0)
        self._expect(".compare-filmstrip-board.is-hero.is-painted").to_have_count(1)
        case.page.click(".compare-hero-back")
        case.page.click("#open-lab-btn")
        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        case.page.locator("#wall-view-btn").press("Enter")
        self._expect(".wall-page").to_be_visible()
        case.assertEqual(self._board_cells(0), painted)

        boards.first.get_by_role("button", name="Rejoin").click()
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(0)
        case.assertEqual(self._board_cells(0), shared[0])
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")
        self._expect_clean_console()

    def test_wall_painting_tools_draw_erase_and_undo_on_the_enlarged_board(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        self._select_compare_board(0)
        hero = case.page.locator(".compare-filmstrip-board.is-hero")
        tools = case.page.locator(".compare-hero-tools")
        shared = self._board_cells(0)

        def tool(name: str) -> Any:
            return tools.get_by_role("button", name=name, exact=True)

        expect(tool("Undo the last painting change")).to_be_disabled()
        tool("Brush size 2").click()
        corner = self._empty_cell(0)
        corner.click()
        drawn = self._board_cells(0)
        case.assertGreater(len(drawn), len(shared) + 1)

        tool("Erase cells").click()
        corner.click()
        case.assertEqual(self._board_cells(0), shared)

        case.page.keyboard.press("Control+z")
        case.assertEqual(self._board_cells(0), drawn)
        tool("Redo the last painting change").click()
        case.assertEqual(self._board_cells(0), shared)

        # A drag draws every cell it crosses as one change.
        tool("Draw cells").click()
        tool("Brush size 1").click()
        start = corner.bounding_box()
        _, column, row = str(corner.get_attribute("data-cell-id")).split(":")
        end = hero.locator(f'[data-cell-id="c:{int(column) + 6}:{row}"]').bounding_box()
        assert start is not None and end is not None
        case.page.mouse.move(start["x"] + start["width"] / 2, start["y"] + start["height"] / 2)
        case.page.mouse.down()
        case.page.mouse.move(end["x"] + end["width"] / 2, end["y"] + end["height"] / 2)
        case.page.mouse.up()
        case.assertEqual(len(self._board_cells(0)), len(shared) + 7)
        tool("Undo the last painting change").click()
        case.assertEqual(self._board_cells(0), shared)

        tool("Clear this board").click()
        case.assertEqual(self._board_cells(0), [])
        self._expect_clean_console()

    def test_lab_draws_shapes_zooms_and_shares_the_enlarged_board(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        case.page.click("#open-lab-btn")
        case.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        hero = case.page.locator(".compare-filmstrip-board.is-hero")
        tools = case.page.locator(".compare-hero-tools")
        svg = hero.locator(".compare-filmstrip-slot svg")
        shared = sorted(self._board_cells(0))
        box = hero.locator(".compare-filmstrip-slot").bounding_box()
        assert box is not None
        middle_x, middle_y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

        # A box drag is one change, drawn whole when the pointer lets go.
        case.page.keyboard.press("r")
        expect(tools.get_by_role("button", name="Draw a rectangle")).to_have_attribute(
            "aria-pressed", "true"
        )
        case.page.mouse.move(middle_x - 60, middle_y - 40)
        case.page.mouse.down()
        case.page.mouse.move(middle_x + 60, middle_y + 40, steps=6)
        case.page.mouse.up()
        boxed = sorted(self._board_cells(0))
        case.assertGreater(len(boxed), len(shared) + 8)
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(1)

        # Zooming and moving change only the view.
        whole = svg.get_attribute("viewBox")
        case.page.mouse.move(middle_x, middle_y)
        case.page.mouse.wheel(0, -500)
        zoomed = svg.get_attribute("viewBox")
        case.assertNotEqual(zoomed, whole)
        case.page.keyboard.press("m")
        case.page.mouse.down()
        case.page.mouse.move(middle_x - 50, middle_y, steps=4)
        case.page.mouse.up()
        case.assertNotEqual(svg.get_attribute("viewBox"), zoomed)
        case.assertEqual(sorted(self._board_cells(0)), boxed)

        def view_width() -> float:
            return float(str(svg.get_attribute("viewBox")).split()[2])

        case.page.keyboard.press("0")
        case.assertGreaterEqual(view_width(), float(str(whole).split()[2]))

        # Inspect names a cell and its neighbors without drawing.
        case.page.keyboard.press("i")
        case.page.mouse.click(middle_x, middle_y)
        expect(tools.locator(".compare-cell-readout")).to_contain_text("neighbors live")
        case.assertEqual(sorted(self._board_cells(0)), boxed)

        # The board's link opens it enlarged, at gen 0. The wall it lands on has
        # that board at that size and rule, so it is drawn there and the others stay.
        case.page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        tools.locator(".compare-board-actions summary").click()
        tools.get_by_role("button", name="Copy link").click()
        self._expect(".compare-status").to_contain_text("Copied a link")
        link = str(case.page.evaluate("navigator.clipboard.readText()"))
        case.assertTrue("#share=v1." in link, link)
        case.goto_page(link, wait_until="load")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1, timeout=60_000)
        self._expect(".compare-status").to_contain_text("Opened a pattern")
        self._expect(".compare-filmstrip-board").to_have_count(4)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")
        case.assertEqual(sorted(self._board_cells(0)), boxed)
        self._expect_clean_console()

    def test_lab_kaleidoscope_stays_symmetrical_through_refresh_and_sharing(self) -> None:
        case = self._case()
        run = {
            "seed": "1",
            "rule": "conway",
            "traversal": "bfs",
            "grid_size": 22,
            "geometries": ["square", "penrose-p3-rhombs"],
        }
        encoded = base64.urlsafe_b64encode(json.dumps(run).encode()).decode().rstrip("=")
        self._open_wall(f"#/compare&run=v1.{encoded}")
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        self._select_compare_board(0)
        tools = case.page.locator(".compare-hero-tools")
        kaleidoscope = tools.get_by_role("button", name="Draw on every copy of a cell at once")

        def lit() -> set[tuple[int, int]]:
            cells = [re.split("[: ]", cell) for cell in self._board_cells(0)]
            return {(int(x), int(y)) for _, x, y, _ in cells}

        def assert_symmetrical() -> None:
            # Copies are 8 squares apart, and the board is 22 wide and high.
            cells = lit()
            block = {(x % 8, y % 8) for x, y in cells}
            case.assertTrue(cells)
            case.assertEqual(
                cells,
                {(x, y) for x in range(22) for y in range(22) if (x % 8, y % 8) in block},
            )

        def step(generations: int) -> None:
            for _ in range(generations):
                case.page.click('.compare-filmstrip-btn[title="Step forward one generation"]')

        shared = lit()
        case.page.keyboard.press("k")
        expect(kaleidoscope).to_have_attribute("aria-pressed", "true")
        for x, y in ((11, 10), (12, 11), (10, 12), (11, 12), (12, 12)):
            case.page.locator(f'.is-hero [data-cell-id="c:{x}:{y}"]').click()
        gliders = lit()
        assert_symmetrical()

        # One press of Random draws a whole pattern, and one undo takes it back.
        tools.get_by_role("button", name="Fill this board at random").click()
        case.assertNotEqual(lit(), gliders)
        assert_symmetrical()
        case.page.keyboard.press("Control+z")
        case.assertEqual(lit(), gliders)

        # The gliders cross the rim, also after a refresh, and end up where they were.
        step(13)
        assert_symmetrical()
        crossing = lit()
        case.assertNotEqual(crossing, gliders)
        case.reload_page(wait_until="load")
        self._expect(".is-hero.is-painted").to_have_count(1, timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 13")
        case.assertEqual(lit(), crossing)
        step(19)
        case.assertEqual(lit(), gliders)

        # So do those on a shared board, for someone who has not seen this wall.
        case.page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        tools.locator(".compare-board-actions summary").click()
        tools.get_by_role("button", name="Copy link").click()
        self._expect(".compare-status").to_contain_text("Copied a link")
        link = str(case.page.evaluate("navigator.clipboard.readText()"))
        case.page.goto("about:blank")
        case.goto_page(link, wait_until="load")
        self._expect(".compare-status").to_contain_text("Opened a pattern", timeout=60_000)
        case.assertEqual(lit(), gliders)
        step(32)
        case.assertEqual(lit(), gliders)

        # Another rule takes the drawing over, and the rim still has no effect.
        case.page.get_by_label("Comparison rule").select_option("life-b2-s23")
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0", timeout=60_000)
        self._expect(".is-hero.is-painted").to_have_count(1)
        case.assertEqual(lit(), gliders)
        step(6)
        case.assertNotEqual(lit(), gliders)
        assert_symmetrical()

        # Penrose rhombs never repeat.
        self._open_wall(f"#/compare&run=v1.{encoded}")
        self._expect(".compare-filmstrip-board").to_have_count(2, timeout=60_000)
        case.assertEqual(lit(), shared)
        self._select_compare_board(1)
        expect(kaleidoscope).to_be_disabled()
        expect(kaleidoscope).to_have_attribute("title", re.compile("tilings that repeat"))
        self._expect_clean_console()

    def test_lab_view_never_shows_the_edge_of_the_board(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        slot = case.page.locator(".is-hero .compare-filmstrip-slot")
        move = case.page.get_by_role("button", name="Move the view")

        def bare_points() -> int:
            """How many points just inside the view's border are not on a tile."""
            return int(
                slot.evaluate(
                    """(slot) => {
                        const { left, top, width, height } = slot.getBoundingClientRect();
                        const isBare = (x, y) =>
                            !document.elementFromPoint(left + x, top + y)?.closest("[data-cell-id]");
                        let bare = 0;
                        for (let at = 0; at <= 40; at += 1) {
                            const x = 3 + ((width - 6) * at) / 40;
                            const y = 3 + ((height - 6) * at) / 40;
                            const sides = [[x, 3], [x, height - 3], [3, y], [width - 3, y]];
                            bare += sides.filter(([x, y]) => isBare(x, y)).length;
                        }
                        return bare;
                    }"""
                )
            )

        # A square grid, then a patch of hats with a ragged outline.
        for board in (0, 3):
            self._select_compare_board(board)
            expect(slot).to_have_count(1)
            case.page.keyboard.press("0")
            # Edges between tiles are not on one, and a point may land on them.
            case.assertLessEqual(bare_points(), 11)
            for _ in range(3):
                case.page.keyboard.press("+")
            expect(move).to_be_enabled()
            case.page.keyboard.press("m")
            box = slot.bounding_box()
            assert box is not None
            middle_x, middle_y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            for right, down in ((1, 1), (1, -1), (-1, -1), (-1, 1), (0, 1), (-1, 0)):
                for _ in range(4):
                    case.page.mouse.move(middle_x, middle_y)
                    case.page.mouse.down()
                    case.page.mouse.move(
                        middle_x + right * box["width"] * 0.45,
                        middle_y + down * box["height"] * 0.45,
                        steps=4,
                    )
                    case.page.mouse.up()
                case.assertLessEqual(bare_points(), 11, f"board {board}, dragged {right}, {down}")
            case.page.keyboard.press("Escape")
        self._expect_clean_console()

    def test_lab_endless_view_goes_on_past_the_edge(self) -> None:
        case = self._case()

        def open_lab(geometries: list[str]) -> None:
            run = {
                "seed": "1",
                "rule": "conway",
                "traversal": "bfs",
                "grid_size": 22,
                "geometries": geometries,
            }
            encoded = base64.urlsafe_b64encode(json.dumps(run).encode()).decode().rstrip("=")
            self._open_wall(f"#/compare&run=v1.{encoded}")
            self._expect(".compare-filmstrip-board").to_have_count(len(geometries), timeout=60_000)
            self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
            self._select_compare_board(0)

        def block() -> set[tuple[int, int]]:
            cells = [re.split("[: ]", cell) for cell in self._board_cells(0)]
            return {(int(x) % 8, int(y) % 8) for _, x, y, _ in cells}

        endless = case.page.get_by_role("button", name="Go on past the edge of the board")
        view = case.page.locator(".is-hero .compare-endless")

        # One press takes the edge away, another repeats what the board shows, and the
        # other boards make room.
        open_lab(["square", "pinwheel-2-1"])
        shared = sorted(self._board_cells(0))
        endless.click()
        expect(view).to_have_count(1)
        case.page.keyboard.press("Control+z")
        expect(view).to_have_count(0)
        case.assertEqual(sorted(self._board_cells(0)), shared)
        case.page.get_by_role("button", name="Fill this board at random").click()
        endless.click()
        case.page.keyboard.press("k")
        self._expect(".is-hero .compare-filmstrip-count").to_contain_text("live in each copy")
        self._expect(".is-strip").to_be_hidden()
        case.page.keyboard.press("n")
        case.page.keyboard.press("k")
        expect(view).to_have_count(0)
        self._expect(".is-strip").to_be_visible()

        # Pinwheel 2-1 never repeats, and its tiles are known only on the board.
        self._select_compare_board(1)
        expect(endless).to_be_disabled()

        # Alone on the wall, a board keeps its size, so its scale is known.
        open_lab(["square"])
        case.page.keyboard.press("k")
        for x, y in ((11, 10), (12, 11), (10, 12), (11, 12), (12, 12)):
            case.page.locator(f'.is-hero [data-cell-id="c:{x}:{y}"]').click()
        glider = block()
        view_box = str(case.page.locator(".is-hero svg.compare-thumb").get_attribute("viewBox"))
        left, top, across, _ = (float(value) for value in view_box.split())
        case.page.keyboard.press("n")
        expect(view).to_have_count(1)
        box = view.bounding_box()
        assert box is not None
        scale = box["width"] / across

        def assert_shows(expected: set[tuple[int, int]]) -> None:
            """Every square on screen is as in the block, by the canvas's own pixels."""
            first_x, first_y = math.ceil(left), math.ceil(top)
            squares = [
                (x, y)
                for x in range(first_x, first_x + int(across) - 1)
                for y in range(first_y, first_y + int(box["height"] / scale) - 1)
            ]
            dark = view.evaluate(
                """(canvas, points) => {
                    const context = canvas.getContext("2d");
                    const ratio = canvas.width / canvas.clientWidth;
                    return points.map(([x, y]) => {
                        const [r, g, b] = context.getImageData(x * ratio, y * ratio, 1, 1).data;
                        return r + g + b < 384;
                    });
                }""",
                [((x + 0.5 - left) * scale, (y + 0.5 - top) * scale) for x, y in squares],
            )
            lit = {square for square, is_dark in zip(squares, dark, strict=True) if is_dark}
            case.assertGreater(len(squares), 100)
            case.assertEqual(lit, {(x, y) for x, y in squares if (x % 8, y % 8) in expected})

        assert_shows(glider)

        # Far beyond the board, which is 22 squares wide, the pattern still goes on.
        middle_x, middle_y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        for _ in range(8):
            case.page.mouse.move(middle_x + 300, middle_y - 120)
            case.page.mouse.down()
            case.page.mouse.move(middle_x - 300, middle_y + 100, steps=5)
            case.page.mouse.up()
            left += 600 / scale
            top -= 220 / scale
        case.assertGreater(left, 60)
        assert_shows(glider)

        # It runs out there, and a square drawn there is drawn on the board too.
        for _ in range(4):
            case.page.click('.compare-filmstrip-btn[title="Step forward one generation"]')
        moved = {((x + 1) % 8, (y + 1) % 8) for x, y in glider}
        assert_shows(moved)
        case.page.keyboard.press("b")
        square = next(
            (x, y)
            for x in range(math.ceil(left) + 8, math.ceil(left) + 16)
            for y in range(math.ceil(top) + 4, math.ceil(top) + 12)
            if (x % 8, y % 8) not in moved
        )
        case.page.mouse.click(
            box["x"] + (square[0] + 0.5 - left) * scale,
            box["y"] + (square[1] + 0.5 - top) * scale,
        )
        drawn = moved | {(square[0] % 8, square[1] % 8)}
        assert_shows(drawn)

        # Another rule keeps the view open, and closing it brings the board back.
        case.page.get_by_label("Comparison rule").select_option("life-b2-s23")
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0", timeout=60_000)
        expect(view).to_have_count(1)
        # The tools may wrap differently now, so the squares are not where they were.
        self._expect(".is-hero .compare-filmstrip-count").to_have_text(
            f"{len(drawn)} live in each copy"
        )
        case.page.keyboard.press("n")
        expect(view).to_have_count(0)
        case.assertEqual(block(), drawn)
        self._expect_clean_console()

    def test_lab_drawing_travels_off_the_board_and_is_kept_there(self) -> None:
        case = self._case()
        run = {
            "seed": "0",
            "rule": "conway",
            "traversal": "bfs",
            "grid_size": 22,
            "geometries": ["square"],
        }
        encoded = base64.urlsafe_b64encode(json.dumps(run).encode()).decode().rstrip("=")
        self._open_wall(f"#/compare&run=v1.{encoded}")
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        self._select_compare_board(0)
        view = case.page.locator(".is-hero .compare-endless")
        count = self._expect(".is-hero .compare-filmstrip-count")
        slot = case.page.locator(".is-hero .compare-filmstrip-slot")

        def dark_pixels() -> int:
            """How much of the view the live cells cover, by the canvas's own pixels."""
            return int(
                view.evaluate(
                    """(canvas) => {
                        const context = canvas.getContext("2d");
                        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
                        let dark = 0;
                        for (let at = 0; at < data.length; at += 4) {
                            dark += data[at] + data[at + 1] + data[at + 2] < 384 ? 1 : 0;
                        }
                        return dark;
                    }"""
                )
            )

        for x, y in ((11, 10), (12, 11), (10, 12), (11, 12), (12, 12)):
            case.page.locator(f'.is-hero [data-cell-id="c:{x}:{y}"]').click()
        case.page.keyboard.press("n")
        expect(view).to_have_count(1)
        count.to_have_text("5 live")
        near = dark_pixels()
        case.assertGreater(near, 0)

        # The board ends 9 squares further on, and the glider goes on past that.
        for _ in range(120):
            case.page.keyboard.press("ArrowRight")
        self._expect(".compare-filmstrip-counter").to_have_text("gen 120")
        count.to_have_text("5 live, out of view")
        case.assertEqual(dark_pixels(), 0)
        case.page.keyboard.press("g")
        count.to_have_text("5 live")
        case.assertLessEqual(abs(dark_pixels() / near - 1), 0.1)

        # Drawing there is as on the board, and one undo takes it back.
        box = slot.bounding_box()
        assert box is not None
        case.page.keyboard.press("l")
        case.page.mouse.move(box["x"] + 40, box["y"] + 40)
        case.page.mouse.down()
        case.page.mouse.move(box["x"] + 200, box["y"] + 40, steps=4)
        case.page.mouse.up()
        count.not_to_have_text("5 live")
        case.page.keyboard.press("Control+z")
        count.to_have_text("5 live")

        # A refresh brings back the drawing, the view, and where to look.
        case.reload_page(wait_until="load")
        expect(view).to_have_count(1, timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 120")
        count.to_have_text("5 live")
        case.assertGreater(dark_pixels(), 0)

        # So does a link, for someone who has not seen this wall.
        case.page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        tools = case.page.locator(".compare-hero-tools")
        tools.locator(".compare-board-actions summary").click()
        tools.get_by_role("button", name="Copy link").click()
        self._expect(".compare-status").to_contain_text("Copied a link")
        link = str(case.page.evaluate("navigator.clipboard.readText()"))
        case.page.evaluate("sessionStorage.clear()")
        case.page.goto("about:blank")
        case.goto_page(link, wait_until="load")
        self._expect(".compare-status").to_contain_text("Opened a pattern", timeout=60_000)
        expect(view).to_have_count(1)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")
        count.to_have_text("5 live")
        case.assertGreater(dark_pixels(), 0)

        # The kaleidoscope repeats it, and without it one copy is left.
        case.page.keyboard.press("k")
        count.to_have_text("5 live in each copy")
        case.assertGreater(dark_pixels(), 2 * near)
        case.page.keyboard.press("k")
        count.to_have_text("5 live")
        case.assertLessEqual(abs(dark_pixels() / near - 1), 0.2)
        self._expect_clean_console()

    def test_lab_setup_changes_keep_a_drawing_that_left_its_board(self) -> None:
        case = self._case()
        run = {
            "seed": "0",
            "rule": "conway",
            "traversal": "bfs",
            "grid_size": 22,
            "geometries": ["square"],
        }
        encoded = base64.urlsafe_b64encode(json.dumps(run).encode()).decode().rstrip("=")
        self._open_wall(f"#/compare&run=v1.{encoded}")
        status = self._expect(".compare-status")
        status.to_contain_text("Filmstrip ready", timeout=60_000)
        self._select_compare_board(0)
        view = case.page.locator(".is-hero .compare-endless")
        count = self._expect(".is-hero .compare-filmstrip-count")
        for x, y in ((11, 10), (12, 11), (10, 12), (11, 12), (12, 12)):
            case.page.locator(f'.is-hero [data-cell-id="c:{x}:{y}"]').click()
        case.page.keyboard.press("n")
        for _ in range(60):
            case.page.keyboard.press("ArrowRight")
        count.to_have_text("5 live, out of view")

        # Other neighbors need other boards, but the view still goes to the glider.
        neighbors = case.page.locator("select").filter(
            has=case.page.locator('option[value="corners"]')
        )
        neighbors.select_option("corners", force=True)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0", timeout=60_000)
        expect(view).to_have_count(1)
        count.to_have_text("5 live")

        # Whirlpool turns about the middle of the board, so nothing can stay out there.
        case.page.get_by_label("Comparison rule").select_option("whirlpool")
        status.to_contain_text("5 live cells past its edge are gone", timeout=60_000)
        expect(view).to_have_count(0)
        self._expect_clean_console()

    def test_lab_goes_on_past_the_edge_of_a_tiling_that_never_repeats(self) -> None:
        case = self._case()
        run = {
            "seed": "1",
            "rule": "penrose-greenberg-hastings",
            "traversal": "bfs",
            "grid_size": 22,
            "geometries": ["heptagonal-7-fold"],
        }
        encoded = base64.urlsafe_b64encode(json.dumps(run).encode()).decode().rstrip("=")
        self._open_wall(f"#/compare&run=v1.{encoded}")
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        self._select_compare_board(0)
        view = case.page.locator(".is-hero .compare-endless")
        count = case.page.locator(".is-hero .compare-filmstrip-count")

        def live() -> int:
            return int(str(count.text_content()).split()[0])

        # It can go on, but it has no copies to draw on.
        expect(
            case.page.get_by_role("button", name="Draw on every copy of a cell at once")
        ).to_be_disabled()
        case.page.keyboard.press("n")
        expect(view).to_have_count(1)
        expect(count).to_have_text("1 live")

        # On the board a wave ends at the rim. Here its ring keeps growing.
        rings = []
        step = case.page.get_by_role("button", name="Step forward one generation")
        for generation in (30, 60, 90):
            step.click(click_count=30)
            self._expect(".compare-filmstrip-counter").to_have_text(f"gen {generation}")
            rings.append(live())
        case.assertGreater(rings[1], 1.6 * rings[0])
        case.assertGreater(rings[2], 1.3 * rings[1])

        # Far off the board there are tiles to draw on, each with all its neighbors.
        box = view.bounding_box()
        assert box is not None
        middle_x, middle_y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        case.page.keyboard.press("m")
        for _ in range(12):
            case.page.mouse.move(middle_x + 300, middle_y + 100)
            case.page.mouse.down()
            case.page.mouse.move(middle_x - 300, middle_y - 100, steps=3)
            case.page.mouse.up()
        expect(count).to_have_text(f"{rings[2]} live, out of view")
        case.page.keyboard.press("l")
        case.page.mouse.move(middle_x - 150, middle_y)
        case.page.mouse.down()
        case.page.mouse.move(middle_x + 150, middle_y + 40, steps=4)
        case.page.mouse.up()
        expect(count).to_have_text(re.compile(r"^\d+ live$"))
        drawn = live()
        case.assertGreater(drawn, rings[2] + 4)
        case.page.keyboard.press("i")
        case.page.mouse.click(middle_x, middle_y - 120)
        self._expect(".compare-cell-readout").to_contain_text("of 4 neighbors live")

        # A refresh brings all of it back, and closing the view keeps it.
        case.reload_page(wait_until="load")
        expect(view).to_have_count(1, timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 90")
        expect(count).to_contain_text(f"{drawn} live")
        case.page.keyboard.press("n")
        expect(view).to_have_count(0)
        self._expect_clean_console()

    def test_lab_runs_a_tilings_own_rule_and_undoes_back_to_the_wall(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        labels = case.page.locator(".compare-filmstrip-label")
        kagome = next(
            index
            for index, label in enumerate(labels.all_text_contents())
            if label.startswith("Kagome")
        )
        self._select_compare_board(kagome)
        rule = case.page.get_by_label("Comparison rule")
        expect(rule.locator('option[value="kagome-life"]')).to_have_count(1)
        rule.select_option("kagome-life")
        self._expect(".compare-filmstrip-board").to_have_count(1, timeout=60_000)
        expect(labels.first).to_contain_text("Kagome")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1)

        case.page.keyboard.press("Control+z")
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        expect(rule).not_to_have_value("kagome-life")
        self._expect_clean_console()

    def test_wall_painting_applies_to_every_board_and_can_be_undone(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        boards = case.page.locator(".compare-filmstrip-board")
        # Off generation 0 this rule shows more than one state, and all of them travel.
        case.page.get_by_role("button", name="Step forward one generation").click(click_count=3)
        self._empty_cell(0).click()
        source = self._board_cells(0)
        before = [self._board_cells(index) for index in range(4)]

        boards.first.get_by_role("button", name="Apply to all").click()
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(0, timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")
        case.assertEqual(self._board_cells(0), source)
        for index in (1, 2, 3):
            case.assertNotEqual(self._board_cells(index), before[index])
        self._expect(".compare-history-snackbar").to_contain_text("to all")

        case.page.keyboard.press("Control+z")
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(1, timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 3")
        case.assertEqual([self._board_cells(index) for index in range(4)], before)

        # The drawing can be undone too, and then all of it done again.
        self._expect(".compare-status").to_contain_text("Filmstrip ready")
        case.page.keyboard.press("Control+z")
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(0)
        case.page.keyboard.press("Control+Shift+z")
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(1)
        case.assertEqual(self._board_cells(0), source)
        case.page.keyboard.press("Control+Shift+z")
        self._expect(".compare-filmstrip-board.is-painted").to_have_count(0, timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")
        case.assertEqual(self._board_cells(0), source)
        self._expect_clean_console()

    def test_wall_painting_survives_adding_and_removing_other_boards(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        case.page.get_by_role("button", name="Step forward one generation").click()
        boards = case.page.locator(".compare-filmstrip-board")
        self._empty_cell(1).click()
        painted = self._board_cells(1)

        case.page.get_by_role("button", name="Add tiling", exact=True).click()
        case.page.fill(".compare-board-tiling-picker-search", "Hexagonal")
        case.page.locator(".compare-board-tiling-choice:not([disabled])").first.click()
        self._expect(".compare-filmstrip-board").to_have_count(5, timeout=60_000)
        expect(boards.nth(1)).to_have_class(re.compile(r"\bis-painted\b"))
        expect(boards.nth(1).locator("polygon.is-live")).to_have_count(len(painted))
        case.assertEqual(self._board_cells(1), painted)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 1")

        self._remove_selected_compare_board(0)
        self._expect(".compare-filmstrip-board").to_have_count(4)
        case.assertEqual(self._board_cells(0), painted)
        self._expect_clean_console()

    def test_wall_drawing_after_an_added_tiling_is_redone_with_it(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        painted = self._expect(".compare-filmstrip-board.is-painted")
        self._empty_cell(0).click()
        first = self._board_cells(0)

        case.page.get_by_role("button", name="Add tiling", exact=True).click()
        case.page.fill(".compare-board-tiling-picker-search", "Hexagonal")
        case.page.locator(".compare-board-tiling-choice:not([disabled])").first.click()
        self._expect(".compare-filmstrip-board").to_have_count(5, timeout=60_000)
        self._expect(".compare-status").to_contain_text("Filmstrip ready")
        self._empty_cell(4).click()
        painted.to_have_count(2)
        second = self._board_cells(4)

        for boards, drawings in ((5, 1), (4, 1), (4, 0)):
            case.page.keyboard.press("Control+z")
            self._expect(".compare-filmstrip-board").to_have_count(boards, timeout=60_000)
            painted.to_have_count(drawings)
            self._expect(".compare-status").not_to_contain_text("Restoring")
        for boards, drawings in ((4, 1), (5, 1), (5, 2)):
            case.page.keyboard.press("Control+Shift+z")
            self._expect(".compare-filmstrip-board").to_have_count(boards, timeout=60_000)
            painted.to_have_count(drawings)
            self._expect(".compare-status").not_to_contain_text("Restoring")
        case.assertEqual(self._board_cells(0), first)
        case.assertEqual(self._board_cells(4), second)

        # A new drawing leaves nothing to redo.
        case.page.keyboard.press("Control+z")
        painted.to_have_count(1)
        self._empty_cell(1).click()
        painted.to_have_count(2)
        case.page.keyboard.press("Control+Shift+z")
        expect(case.page.locator(".compare-filmstrip-board").nth(4)).not_to_have_class(
            re.compile(r"\bis-painted\b")
        )
        self._expect_clean_console()

    def test_wall_narrow_workspace_uses_exclusive_accessible_drawers(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        case.page.set_viewport_size({"width": 820, "height": 900})
        setup = case.page.locator(".compare-setup-sidebar")
        inspector = case.page.locator(".compare-inspector")
        setup_toggle = case.page.locator('.compare-more-items [aria-label="Configure the run"]')
        inspector_toggle = case.page.locator(
            '.compare-more-items [aria-label="Inspect selected board"]'
        )
        expect(setup).to_have_attribute("inert", "")
        expect(inspector).to_have_attribute("inert", "")
        expect(setup).not_to_be_visible()
        expect(inspector).not_to_be_visible()
        expect(setup_toggle).to_have_attribute("aria-expanded", "false")
        expect(inspector_toggle).to_be_enabled()

        self._open_from_more("Configure the run", keyboard=True)
        expect(setup).not_to_have_attribute("inert", "")
        expect(setup).to_be_visible()
        expect(setup_toggle).to_have_attribute("aria-expanded", "true")
        self._expect(".compare-setup-run").to_be_visible()

        self._open_from_more("Inspect selected board", keyboard=True)
        expect(setup).to_have_attribute("inert", "")
        expect(inspector).not_to_have_attribute("inert", "")
        expect(setup).not_to_be_visible()
        expect(inspector).to_be_visible()
        expect(inspector_toggle).to_have_attribute("aria-expanded", "true")
        # Opening the inspector without a chosen board shows the general
        # explainer, and the board-specific actions stay disabled.
        self._expect(".compare-explainer-body").to_contain_text("Same seed")
        self._expect(".compare-hero-enlarge").to_be_disabled()
        self._expect(".compare-inspector-replace").to_be_disabled()
        self._expect(".compare-inspector-remove").to_be_disabled()

        case.page.get_by_role("button", name="Close inspector").press("Enter")
        expect(inspector).to_have_attribute("inert", "")
        expect(case.page.locator(".compare-more-toggle")).to_be_focused()

        # A narrow inspector is a full overlay, so focusing a board does not pop
        # it over the board; the ⓘ button opens it on the focused board, with
        # its stats, toolbelt, and enabled actions.
        case.page.locator(".compare-filmstrip-board-chrome").first.click()
        expect(inspector).to_have_attribute("inert", "")
        self._open_from_more("Inspect selected board")
        expect(inspector).not_to_have_attribute("inert", "")
        expect(inspector).to_be_visible()
        expect(inspector_toggle).to_have_attribute("aria-expanded", "true")
        self._expect(".compare-explainer-body").to_contain_text("Generation0")
        self._expect(".compare-hero-enlarge").to_be_enabled()
        self._expect(".compare-inspector-replace").to_be_enabled()
        self._expect(".compare-inspector-remove").to_be_enabled()
        self._expect('.compare-dock-icon[aria-label="Copy run link"]').to_be_visible()

        case.page.get_by_role("button", name="Close inspector").press("Enter")
        expect(inspector).to_have_attribute("inert", "")
        self._expect('.compare-filmstrip-btn[aria-label="Play / pause"]').to_be_visible()
        case.assertLessEqual(
            case.page.evaluate("() => document.documentElement.scrollWidth"),
            case.page.evaluate("() => innerWidth"),
        )

    def test_wall_names_boards_and_edits_the_selection_in_place(self) -> None:
        # Boards carry their friendly catalog label (not the raw geometry
        # key), selected-board replacement preserves its wall position, and
        # removal stays in the persistent Inspector toolbelt.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [1280, 900])
        case.page.set_viewport_size({"width": 800, "height": 900})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [800, 900])

        self._expect(".compare-filmstrip-label >> nth=0").to_have_text("Square")
        self._expect(".compare-filmstrip-label >> nth=2").to_have_text("Penrose P3 Rhombs")

        # Selection is the sole target; Replace keeps that position.
        labels_before = case.page.locator(".compare-filmstrip-label").all_text_contents()
        self._select_compare_board(2)
        replace_selected = case.page.locator(".compare-inspector-replace")
        expect(replace_selected).to_have_text("Replace")
        expect(replace_selected).to_have_attribute(
            "aria-label", re.compile(re.escape(labels_before[2]))
        )
        replace_selected.click()
        self._expect(".compare-board-tiling-picker-search").to_be_focused()
        replacement = case.page.locator(
            ".compare-board-tiling-choice:not(:disabled):not(.is-current)"
        ).first
        replacement_label = replacement.locator(
            ".compare-board-tiling-choice-copy > span"
        ).inner_text()
        replacement.click()
        self._expect(".compare-filmstrip-label >> nth=2").to_have_text(
            replacement_label, timeout=60_000
        )
        labels_after = case.page.locator(".compare-filmstrip-label").all_text_contents()
        case.assertEqual(labels_after[:2], labels_before[:2])
        case.assertEqual(labels_after[3:], labels_before[3:])

        # Tiles have no mutation controls. The selected action names its target.
        case.assertEqual(case.page.locator(".compare-filmstrip-remove").count(), 0)
        first_label = case.page.locator(".compare-filmstrip-label").first.inner_text()
        self._select_compare_board(0)
        first_remove = case.page.locator(".compare-inspector-remove")
        expect(first_remove).to_be_visible()
        expect(first_remove).to_have_text("Remove")
        expect(first_remove).to_have_attribute("aria-label", re.compile(re.escape(first_label)))
        first_remove.click()
        self._expect(".compare-status").to_contain_text("Removed Square")
        self._expect(".compare-filmstrip-board").to_have_count(3, timeout=60_000)
        self._expect(".compare-filmstrip-label >> nth=0").to_have_text(
            "Kagome / Trihexagonal (3.6.3.6)"
        )

        # Compact down to the one-board minimum. Survivor order is stable, and
        # the single Remove action remains visible, disabled, and explained.
        for remaining in (2, 1):
            survivor_labels = case.page.locator(".compare-filmstrip-label").all_text_contents()[1:]
            self._select_compare_board(0)
            second_remove = case.page.locator(".compare-inspector-remove")
            expect(second_remove).to_be_enabled(timeout=60_000)
            second_remove.press("Enter")
            self._expect(".compare-filmstrip-board").to_have_count(remaining, timeout=60_000)
            case.assertEqual(
                case.page.locator(".compare-filmstrip-label").all_text_contents(), survivor_labels
            )
        self._select_compare_board(0)
        self._open_from_more("Inspect selected board")
        minimum_remove = case.page.locator(".compare-inspector-remove")
        expect(minimum_remove).to_be_visible()
        expect(minimum_remove).to_be_disabled()
        expect(minimum_remove).to_have_attribute("title", "Keep at least one tiling on the wall")
        case.page.click(".compare-inspector-close")

        # Add through the wall-local visual picker. Each addition appends, and
        # the first picker is opened from the keyboard to keep the in-wall
        # workflow accessible.
        additions = [
            "Ammann-Beenker",
            "Penrose P3 Rhombs",
            "Kagome / Trihexagonal (3.6.3.6)",
            "Chair",
            "Snub Trihexagonal (3.3.3.3.6)",
        ]
        for index, add_label in enumerate(additions):
            labels_before_add = case.page.locator(".compare-filmstrip-label").all_text_contents()
            add_button = case.page.locator(".compare-filmstrip-add")
            expect(add_button).to_be_visible()
            expect(add_button).to_be_enabled(timeout=60_000)
            if index == 0:
                add_button.press("Enter")
            else:
                add_button.click()
            self._expect(".compare-board-tiling-picker[aria-label='Add tiling']").to_be_visible()
            self._expect(".compare-board-tiling-picker-search").to_be_focused()
            case.page.fill(".compare-board-tiling-picker-search", add_label)
            # A search may also find the tiling's other adjacencies; take the plain one.
            filtered_choices = case.page.locator(
                ".compare-board-tiling-choice:not(:disabled)", has_text=add_label
            ).filter(has_not_text="adjacency")
            case.assertEqual(filtered_choices.count(), 1)
            filtered_choices.first.click()
            self._expect(".compare-filmstrip-board").to_have_count(
                len(labels_before_add) + 1, timeout=60_000
            )
            labels_after_add = case.page.locator(".compare-filmstrip-label").all_text_contents()
            case.assertEqual(labels_after_add[:-1], labels_before_add)
            case.assertEqual(labels_after_add[-1], add_label)

        # Boards this small leave room for more than six.
        expect(case.page.locator(".compare-filmstrip-add")).to_be_enabled(timeout=60_000)
        self._expect(".compare-filmstrip-board").to_have_count(6)

        add_label = additions[-1]
        dense_board = case.page.locator(".compare-filmstrip-board").filter(
            has=case.page.locator(".compare-filmstrip-label", has_text=add_label)
        )
        expect(dense_board.locator(".compare-thumb")).to_be_visible(timeout=60_000)
        expect(dense_board.locator(".compare-filmstrip-slot")).not_to_have_text("too large")

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_local_removal_reconciles_pending_setup_and_keyboard_state(self) -> None:
        # A setup edit queued inside the scheduler must be rebased onto the
        # survivor set, never restore a board removed during the debounce. The
        # same local transaction closes stale pickers and restores keyboard
        # focus to a useful surviving control.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        labels_before = case.page.locator(".compare-filmstrip-label").all_text_contents()
        self._select_compare_board(0)
        expect(case.page.locator(".compare-inspector-remove")).to_be_enabled(timeout=60_000)

        # Reach the setup field through the visible sheet, then dispatch the
        # input and keyboard-focused removal in one task to pin the debounce
        # ordering deterministically.
        self._open_from_more("Configure the run")
        self._expect(".compare-config-sheet.is-open").to_be_visible()
        grid_size = case.page.locator(".compare-form label", has_text="Grid size").locator("input")
        expect(grid_size).to_be_visible()
        removal_state = case.page.evaluate(
            """() => {
                const gridSize = [...document.querySelectorAll('.compare-form label')]
                    .find((label) => label.textContent?.includes('Grid size'))
                    ?.querySelector('input');
                const remove = document.querySelector('.compare-inspector-remove');
                if (!(gridSize instanceof HTMLInputElement) || !(remove instanceof HTMLButtonElement)) {
                    throw new Error('missing pending-removal controls');
                }
                gridSize.value = String(Number(gridSize.value) + 1);
                gridSize.dispatchEvent(new Event('input', { bubbles: true }));
                remove.focus();
                remove.click();
                return {
                    count: document.querySelectorAll('.compare-filmstrip-board').length,
                    activeLabel: document.activeElement?.getAttribute('aria-label'),
                };
            }"""
        )
        case.assertEqual(removal_state["count"], 3)
        case.assertEqual(
            removal_state["activeLabel"],
            f"{labels_before[1]}: enlarge this board",
        )
        case.page.click(".compare-config-sheet-close")

        # The queued run settles with the setup change and the same three
        # survivors. A stale four-board completion would fail both count/order
        # and leave the setup action stale rather than Up to date.
        expect(case.page.locator(".compare-setup-run")).to_have_text("Up to date", timeout=60_000)
        self._expect(".compare-filmstrip-board").to_have_count(3)
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(), labels_before[1:]
        )

        # Removing while the Add search owns focus closes and clears the picker,
        # focuses the stable Add button, and the next Enter reopens immediately.
        add_button = case.page.locator(".compare-filmstrip-add")
        add_button.press("Enter")
        self._expect(".compare-board-tiling-picker-search").to_be_focused()
        case.page.evaluate("() => document.querySelector('.compare-inspector-remove')?.click()")
        self._expect(".compare-filmstrip-board").to_have_count(2)
        case.assertEqual(case.page.locator(".compare-board-tiling-picker").count(), 0)
        expect(add_button).to_be_focused()
        add_button.press("Enter")
        self._expect(".compare-board-tiling-picker").to_be_visible()
        self._expect(".compare-board-tiling-picker-search").to_be_focused()
        case.page.click(".compare-board-tiling-picker-close")

        case.page.click('.compare-filmstrip-btn[aria-label="Play / pause"]')
        self._expect(".compare-status").to_contain_text("Playing 2 tilings")
        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_rapid_board_removal_holds_the_one_board_minimum(self) -> None:
        # Removal is local and instant, but the selected action must still stop
        # synchronously at the one-board floor during a repeated activation.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        self._select_compare_board(0)
        # Wait for the wall to go idle (selected Remove enabled) so the burst is
        # not swallowed by the initial in-flight-rebuild guard.
        expect(case.page.locator(".compare-inspector-remove")).to_be_enabled(timeout=60_000)

        # Reuse the one persistent button. Its target advances to the nearest
        # survivor, then it disables before the fourth activation.
        case.page.evaluate(
            """() => {
                const remove = document.querySelector('.compare-inspector-remove');
                if (!(remove instanceof HTMLButtonElement)) {
                    throw new Error('missing selected Remove action');
                }
                for (let press = 0; press < 4; press += 1) {
                    remove.click();
                }
            }"""
        )

        # The wall settles at the floor -- one board, never none -- and Remove
        # stays visible, disabled, and explained.
        self._expect(".compare-filmstrip-board").to_have_count(1, timeout=60_000)
        self._expect(".compare-stage-hero").not_to_be_visible()
        self._open_from_more("Inspect selected board")
        remove = case.page.locator(".compare-inspector-remove")
        expect(remove).to_be_visible()
        expect(remove).to_be_disabled()
        expect(remove).to_have_attribute("title", "Keep at least one tiling on the wall")

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_mobile_capacity_keeps_actions_visible_and_blocks_max_plus_one(self) -> None:
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        def add_tiling(label: str, expected_count: int) -> None:
            labels_before = case.page.locator(".compare-filmstrip-label").all_text_contents()
            add_button = case.page.locator(".compare-filmstrip-add")
            expect(add_button).to_be_visible()
            expect(add_button).to_be_enabled(timeout=60_000)
            add_button.click()
            self._expect(".compare-board-tiling-picker-search").to_be_focused()
            case.page.fill(".compare-board-tiling-picker-search", label)
            choice = case.page.locator(".compare-board-tiling-choice:not(:disabled)").filter(
                has=case.page.get_by_text(label, exact=True)
            )
            case.assertEqual(choice.count(), 1)
            choice.click()
            self._expect(".compare-filmstrip-board").to_have_count(expected_count, timeout=60_000)
            labels_after = case.page.locator(".compare-filmstrip-label").all_text_contents()
            case.assertEqual(labels_after[:-1], labels_before)
            case.assertEqual(labels_after[-1], label)

        # Begin with six boards on a wide screen, two of them structural outliers:
        # an aperiodic patch and the dense periodic snub trihexagonal board.
        add_tiling("Ammann-Beenker", 5)
        dense_label = "Snub Trihexagonal (3.3.3.3.6)"
        add_tiling(dense_label, 6)
        desktop_labels = case.page.locator(".compare-filmstrip-label").all_text_contents()
        expect(case.page.locator(".compare-filmstrip-add")).to_be_enabled(timeout=60_000)

        # Narrowing changes only future capacity. Existing boards and order are
        # preserved, while the one-past action remains visible and explained.
        case.page.set_viewport_size({"width": 390, "height": 844})
        case.assertEqual(case.page.evaluate("() => [innerWidth, innerHeight]"), [390, 844])
        self._expect(".compare-filmstrip-board").to_have_count(6)
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(), desktop_labels
        )
        mobile_add = case.page.locator(".compare-filmstrip-add")
        expect(mobile_add).to_be_visible()
        expect(mobile_add).to_be_disabled()
        expect(mobile_add).to_have_attribute(
            "title",
            "No other tiling fits. This screen holds up to 4 tilings and 25,000 cells.",
        )
        case.assertLessEqual(
            case.page.evaluate("() => document.documentElement.scrollWidth"),
            case.page.evaluate("() => innerWidth"),
        )

        # Remove from the beginning at three different board positions. The
        # survivors stay ordered, then the mobile maximum accepts exactly one.
        expected_labels = list(desktop_labels)
        removed_labels: list[str] = []
        for index in (0, 2, 1):
            self._remove_selected_compare_board(index)
            removed_labels.append(expected_labels.pop(index))
            self._expect(".compare-filmstrip-board").to_have_count(
                len(expected_labels), timeout=60_000
            )
            case.assertEqual(
                case.page.locator(".compare-filmstrip-label").all_text_contents(), expected_labels
            )
        add_tiling(removed_labels[0], 4)
        mobile_labels = case.page.locator(".compare-filmstrip-label").all_text_contents()
        expect(case.page.locator(".compare-filmstrip-add")).to_be_visible()
        expect(case.page.locator(".compare-filmstrip-add")).to_be_disabled()

        # Cross the responsive breakpoint without reordering, then restore wide
        # capacity and append back to six.
        case.page.set_viewport_size({"width": 800, "height": 900})
        case.assertEqual(
            case.page.locator(".compare-filmstrip-label").all_text_contents(), mobile_labels
        )
        case.page.set_viewport_size({"width": 1280, "height": 900})
        add_tiling(removed_labels[1], 5)
        add_tiling(removed_labels[2], 6)
        expect(case.page.locator(".compare-filmstrip-add")).to_be_enabled(timeout=60_000)
        case.assertLessEqual(
            case.page.evaluate("() => document.documentElement.scrollWidth"),
            case.page.evaluate("() => innerWidth"),
        )

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_is_limited_by_its_cells(self) -> None:
        case = self._case()
        run = {
            "seed": "",
            "rule": "life-b2-s23",
            "traversal": "bfs",
            "pattern": "acorn",
            "grid_size": 64,
            "geometries": ["spectre", "square", "hex", "triangle", "pythagorean", "tiltwork"],
        }
        # The largest grid leaves room for only a small board beside these six.
        self._open_wall(f"#/compare&{_encode_compare_run_fragment(run)}")
        self._expect(".compare-filmstrip-board").to_have_count(6, timeout=60_000)
        cells = case.page.locator(".compare-filmstrip-slot [data-cell-id]").count()
        case.assertGreater(cells, 24_000)
        case.assertLessEqual(cells, 25_000)

        def choice(label: str) -> Any:
            case.page.fill(".compare-board-tiling-picker-search", label)
            return case.page.locator(".compare-board-tiling-choice").filter(
                has=case.page.get_by_text(label, exact=True)
            )

        add_button = case.page.locator(".compare-filmstrip-add")
        expect(add_button).to_be_enabled(timeout=60_000)
        add_button.click()
        rhombs = choice("Penrose P3 Rhombs")
        expect(rhombs).to_be_disabled()
        expect(rhombs).to_have_attribute(
            "title",
            f"This tiling needs 1,146 cells, and the wall has room for {25_000 - cells:,}. "
            "Remove a tiling or choose a smaller grid.",
        )
        case.page.click(".compare-board-tiling-picker-close")

        # On a smaller grid many more boards fit, and each stays readable.
        self._open_from_more("Configure the run")
        grid_size = case.page.locator(".compare-form label", has_text="Grid size").locator("input")
        grid_size.fill("6")
        case.page.get_by_role("tab", name="Tilings").click()
        case.page.click(".compare-tilings-presets button:has-text('All')")
        self._expect(".compare-status").to_contain_text("were not added")
        case.page.get_by_role("button", name="Close configuration").click()
        self._expect(".compare-filmstrip-board").not_to_have_count(6, timeout=60_000)
        boards = case.page.locator(".compare-filmstrip-board")
        case.assertGreater(boards.count(), 12)
        box = boards.first.bounding_box()
        case.assertGreaterEqual(box["width"] if box else 0, 200)

        # The other boards scroll past the enlarged one.
        boards.first.locator(".compare-filmstrip-expand").click()
        hero = case.page.locator(".compare-filmstrip-board.is-hero")
        expect(hero).to_have_count(1)
        before = hero.bounding_box()
        boards.last.scroll_into_view_if_needed()
        case.assertEqual(hero.bounding_box(), before)
        others = boards.last.bounding_box()
        case.assertGreaterEqual(others["height"] if others else 0, 96)

    def test_wall_enforces_setup_boundaries_and_uses_the_selected_limits(self) -> None:
        # Block one-past values before dispatch, and prove that the accepted
        # maximum reaches the rendered wall.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        # Use two ordinary survivors so the boundary journey remains fast in the
        # standalone worker while still crossing board-management and rerun state.
        for expected_count in (3, 2):
            self._remove_selected_compare_board(
                case.page.locator(".compare-filmstrip-board").count() - 1
            )
            self._expect(".compare-filmstrip-board").to_have_count(expected_count, timeout=60_000)
            if expected_count > 2:
                expect(case.page.locator(".compare-inspector-remove")).to_be_enabled(timeout=60_000)
        labels = case.page.locator(".compare-filmstrip-label").all_text_contents()

        # The setup form opens on demand from the More menu.
        self._open_from_more("Configure the run")
        self._expect(".compare-config-sheet.is-open").to_be_visible()
        grid_size = case.page.locator(".compare-form label", has_text="Grid size").locator("input")
        wall_run = case.page.locator(".compare-setup-run")

        expect(grid_size).to_have_attribute("max", "64")

        grid_size.fill("65")
        expect(wall_run).to_be_disabled()
        expect(wall_run).to_have_attribute("title", "Grid size must be an integer from 2 to 64.")

        grid_size.fill("2")
        expect(wall_run).to_be_enabled()
        expect(wall_run).to_have_text("Up to date", timeout=60_000)
        case.page.get_by_role("button", name="Close configuration").click()
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text("gen 0")
        square_board = case.page.locator(".compare-filmstrip-board").filter(
            has=case.page.locator(".compare-filmstrip-label", has_text="Square")
        )
        # The square tiling itself starts at three cells a side.
        expect(square_board.locator("[data-cell-id]")).to_have_count(9)
        case.assertEqual(case.page.locator(".compare-filmstrip-label").all_text_contents(), labels)

        # The square board's cell count proves the selected 64 x 64 request,
        # rather than a silent clamp.
        self._open_from_more("Configure the run")
        grid_size.fill("64")
        expect(wall_run).to_have_text("Up to date", timeout=60_000)
        case.page.get_by_role("button", name="Close configuration").click()
        self._expect(".compare-status").to_contain_text("Filmstrip ready", timeout=60_000)
        expect(square_board.locator("[data-cell-id]")).to_have_count(4096)
        case.assertEqual(case.page.locator(".compare-filmstrip-label").all_text_contents(), labels)

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_hides_rules_it_cannot_show_and_runs_wireworld_on_wire(self) -> None:
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        rule_select = case.page.locator("select[aria-label='Comparison rule']")
        rule_values = rule_select.locator("option").evaluate_all(
            "options => options.map(option => option.value)"
        )
        expected_wall_rules = {
            rule["name"]
            for rule in RuleRegistry().describe_rules()
            if rule["supports_all_topologies"] and rule["compatible_tiling_families"] is None
        }
        case.assertEqual(set(rule_values), expected_wall_rules)
        case.assertTrue("kagome-life" not in rule_values)
        case.assertTrue(not any(value.startswith("archlife") for value in rule_values))

        # No seed shape has the wires WireWorld needs, so the rule brings a seed that has.
        seed_select = case.page.locator('select[aria-label="Comparison seed"]')
        expect(seed_select).to_have_value("r-pentomino")
        rule_select.select_option("wireworld")
        expect(seed_select).to_have_value("wire")
        self._expect(".compare-setup-run").to_have_text("Up to date", timeout=60_000)
        self._expect(".compare-status").to_contain_text("Filmstrip ready")
        self._expect("select[aria-label='Comparison rule']").to_have_value("wireworld")

        # WireWorld's electron head deterministically becomes a tail. Checking
        # the rule's state colours before and after one shared step proves the
        # applied rule reached the filmstrip, beyond merely changing the select.
        board = case.page.locator(".compare-filmstrip-board").first
        head_id = board.locator('polygon[data-state="1"]').first.get_attribute("data-cell-id")
        head = board.locator(f'polygon[data-cell-id="{head_id}"]')
        case.assertEqual(self._drawn_color(head), "#2f80ed")
        case.page.get_by_role("button", name="Step forward one generation").click()
        expect(head).to_have_attribute("data-state", "2")
        case.assertEqual(self._drawn_color(head), "#d64e4e")

        rule_select.select_option("conway")
        expect(seed_select).to_have_value("r-pentomino")
        case.assertEqual(seed_select.locator('option[value="wire"]').count(), 0)

    def test_wall_board_shows_what_is_drawn_on_it(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        cell = self._empty_cell(0)
        empty = self._drawn_color(cell)
        cell.click()
        expect(cell).to_have_attribute("data-state", "1")
        drawn = self._drawn_color(cell)
        case.assertNotEqual(drawn, empty)

        # Enlarging the board draws it anew at another size, with the same cells. The
        # seed stays in the middle; a cell near an edge can end up out of view.
        seed = case.page.locator(".compare-filmstrip-board").first.locator(
            f'polygon.is-live:not([data-cell-id="{cell.get_attribute("data-cell-id")}"])'
        )
        case.page.locator(".compare-filmstrip-board-chrome").first.click()
        self._expect(".compare-filmstrip-board.is-hero").to_be_visible()
        case.assertEqual(self._drawn_color(seed.first), drawn)

    def test_wireworld_wall_keeps_sparking(self) -> None:
        case = self._case()
        self._open_wall_at_rest()
        case.page.select_option('select[aria-label="Featured wall"]', label="Sparks in WireWorld")
        self._expect("select[aria-label='Comparison rule']").to_have_value(
            "wireworld", timeout=60_000
        )
        self._expect(".compare-filmstrip-label >> nth=1").to_have_text("Hexagonal", timeout=60_000)
        self._expect(".compare-status").not_to_contain_text("Error:")

        # Every board still has an electron head long after a wire-less seed stops.
        self._expect(".compare-filmstrip-counter").to_have_text(
            re.compile(r"^gen [1-9]\d"), timeout=30_000
        )
        boards = case.page.locator(".compare-filmstrip-board")
        expect(boards).to_have_count(4)
        for index in range(4):
            heads = boards.nth(index).locator('polygon.is-live[data-state="1"]')
            expect(heads.first).to_be_visible()

        self._expect('select[aria-label="Comparison seed"]').to_have_value("wire")

        # A seed shape has no wires; the caption says so instead of just stopping.
        case.page.select_option('select[aria-label="Comparison seed"]', "acorn")
        self._expect(".compare-caption-description").to_contain_text("WireWorld needs wires")

    def test_wall_applies_bits_seed_from_the_bar(self) -> None:
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        seed_select = case.page.locator('select[aria-label="Comparison seed"]')
        self._expect('select[aria-label="Comparison seed"]').to_have_value("r-pentomino")
        seed_select.select_option("")
        self._expect(".compare-setup-run").to_have_text("Up to date", timeout=60_000)
        self._expect(".compare-status").not_to_contain_text("Error:")
        self._expect('select[aria-label="Comparison seed"]').to_have_value("")

        unexpected_console = [
            message
            for message in case.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        case.assertEqual(unexpected_console, [])

    def test_wall_apply_to_all_keeps_seed_placement_previews_live(self) -> None:
        # Applying a painting while a named shape is the seed source converts it
        # to a seed string programmatically; the seed-placement thumbnails in
        # the config sheet must be refetched with the traversal order, or they
        # render every subsequent seed string as an empty board.
        case = self._case()
        self._open_wall_at_rest()
        board = case.page.locator(".compare-filmstrip-board").first
        self._empty_cell(0).click()
        board.get_by_role("button", name="Apply to all").click()
        case.page.wait_for_function(
            """() => [...document.querySelectorAll('input.compare-field[type="text"]')]
                .some((input) => !input.disabled && /^[0-9]+$/.test(input.value))"""
        )

        # The converted seed still has live cells, so the placement previews in
        # the config sheet must show them (accent-filled cells), not blanks.
        # The config sheet opens on demand from the More menu.
        self._open_from_more("Configure the run")
        self._expect(".compare-config-sheet.is-open").to_be_visible()
        case.page.wait_for_function(
            """() => {
                const cells = document.querySelectorAll(".compare-seedpreview svg [fill]");
                return [...cells].some((cell) =>
                    (cell.getAttribute("fill") ?? "").includes("accent")
                    && cell.getBoundingClientRect().right
                        <= document.querySelector(".compare-config-sheet")
                            .getBoundingClientRect().right);
            }""",
            timeout=60_000,
        )

    def test_wall_scrubs_an_invalid_focus_deep_link_from_the_hash(self) -> None:
        # A stale or mistyped #focus= slug must not linger in the URL claiming
        # a speaker view that isn't there; a valid slug still deep-links.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        case.page.evaluate("() => { window.location.hash = '#focus=not-a-board'; }")
        case.page.wait_for_function("() => !window.location.hash.includes('focus=')")
        self._expect(".compare-filmstrip--speaker").to_have_count(0)

        case.page.evaluate("() => { window.location.hash = '#focus=square'; }")
        self._expect(".compare-filmstrip--speaker").to_have_count(1)
        case.page.wait_for_function("() => window.location.hash.includes('focus=square')")

    def test_loading_saved_run_clears_previous_focused_board_route(self) -> None:
        # A saved run replaces the wall wholesale. Its previous speaker route
        # must be cleared with the old boards, or the replacement wall silently
        # focuses the same geometry as soon as its filmstrip attaches.
        case = self._case()
        self._open_wall()
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)

        self._open_from_more("Configure the run")
        case.page.click("#compare-config-tab-saved")
        case.page.fill('input[aria-label="Saved run name"]', "Focus replacement run")
        case.page.get_by_role("button", name="Save run", exact=True).click()
        self._expect(".compare-status").to_contain_text("Saved run")
        case.page.get_by_role("button", name="Close configuration").click()

        case.page.locator(".compare-filmstrip-board-chrome").first.click()
        self._expect(".compare-filmstrip--speaker").to_have_count(1)
        case.page.wait_for_function("() => window.location.hash.includes('focus=square')")

        self._open_from_more("Configure the run")
        case.page.click("#compare-config-tab-saved")
        case.page.get_by_role("button", name="Load run", exact=True).click()

        case.page.wait_for_function("() => !window.location.hash.includes('focus=')")
        self._expect(".compare-filmstrip--speaker:visible").to_have_count(0)
        case.page.get_by_role("button", name="Close configuration").click()
        run_button = case.page.locator('.compare-filmstrip-btn[aria-label="Run comparison"]')
        self._expect('.compare-filmstrip-btn[aria-label="Run comparison"]').to_be_enabled()
        run_button.click()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        self._expect(".compare-filmstrip--speaker:visible").to_have_count(0)
        case.page.wait_for_function("() => !window.location.hash.includes('focus=')")


class CellularAutomatonUITests(SharedUiFlowMixin, BrowserAppTestCase):
    page_viewport: ClassVar[ViewportSize | None] = {"width": 1280, "height": 900}

    def setUp(self) -> None:
        super().setUp()
        self.initialize_shared_ui_flow()

    def test_a_phone_held_sideways_shows_the_first_boards_names(self) -> None:
        for width, height in ((844, 390), (667, 375), (740, 360)):
            with self.subTest(width=width):
                self.page.set_viewport_size({"width": width, "height": height})
                self._open_wall_at_rest()
                boards = self.page.locator(".compare-filmstrip-boards").bounding_box()
                name = self.page.locator(".compare-filmstrip-label").first.bounding_box()
                assert boards is not None and name is not None
                self.assertLessEqual(
                    name["y"] + name["height"], boards["y"] + boards["height"], boards
                )

    def test_enlarged_board_keeps_its_height_on_a_phone_held_sideways(self) -> None:
        self._open_wall_at_rest()
        for width, height in ((844, 390), (667, 375)):
            self.page.set_viewport_size({"width": width, "height": height})
            self.page.locator(".compare-filmstrip-board-chrome").first.click()
            hero = self.page.locator(".compare-filmstrip-board.is-hero")
            tools = self.page.locator(".compare-hero-tools")
            expect(tools).to_be_visible()
            board_box, tools_box = hero.bounding_box(), tools.bounding_box()
            assert board_box is not None and tools_box is not None
            self.assertGreater(board_box["height"], height / 2)
            self.assertGreaterEqual(tools_box["x"], board_box["x"] + board_box["width"])
            self.assertLessEqual(tools_box["x"] + tools_box["width"], width)

            # The tools scroll in their own column, and so does their menu.
            tools.locator(".compare-pattern-menu-toggle").click()
            for item in tools.locator(".compare-board-action").all():
                item.click(trial=True)
            self.assertEqual(hero.bounding_box(), board_box)
            tools.get_by_text("Back to wall").click()
            self._expect(".compare-filmstrip--speaker:visible").to_have_count(0)
        self._expect_clean_console()

    def test_scrolling_turns_from_one_wall_to_the_next(self) -> None:
        self._open_wall_at_rest()
        wall = self._expect('select[aria-label="Featured wall"]')
        position = self._expect(".compare-caption-position")
        boards = self.page.locator(".compare-filmstrip-board")
        page = ".compare-filmstrip-boards"

        # One turn per gesture, and the wall opened from the menu is still the page.
        self.page.locator(page).hover()
        for _ in range(4):
            self.page.mouse.wheel(0, 60)
        self.page.wait_for_timeout(400)
        self._expect(".compare-filmstrip-label >> nth=0").not_to_have_text("Square")
        expect(boards).to_have_count(4, timeout=60_000)
        self.assertRegex(self.page.locator(".compare-caption-position").inner_text(), r"^2 / ")
        self.page.mouse.wheel(0, -120)
        position.to_have_text(re.compile(r"^1 / "))
        expect(boards).to_have_count(4, timeout=60_000)

        # A wall of your own stays as the last page. The menu lists it with the others.
        pages = self.page.locator('select[aria-label="Featured wall"] option').count()
        self.page.locator('select[aria-label="Comparison rule"]').select_option("conway")
        wall.to_have_value("")
        self.page.wait_for_timeout(400)
        self.page.locator(page).hover()
        self.page.mouse.wheel(0, 120)
        position.to_have_text(f"1 / {pages}")
        self.page.wait_for_timeout(400)
        self.page.mouse.wheel(0, -120)
        position.to_have_text(f"{pages} / {pages}")
        self._expect('select[aria-label="Comparison rule"]').to_have_value("conway")
        self._expect_clean_console()

    def test_swiping_up_and_down_turns_the_walls_on_a_phone(self) -> None:
        self.page.set_viewport_size({"width": 390, "height": 844})
        touch = self.page.context.new_cdp_session(self.page)
        touch.send("Emulation.setTouchEmulationEnabled", {"enabled": True})
        self._open_wall_at_rest()
        position = self._expect(".compare-caption-position")
        painted = self._expect(".compare-filmstrip-board.is-painted")
        boards = self.page.locator(".compare-filmstrip-board")

        def swipe(dx: int, dy: int) -> None:
            box = boards.first.locator(".compare-filmstrip-slot").bounding_box()
            assert box is not None
            x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            start = [{"x": x, "y": y}]
            touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": start})
            for step in range(1, 11):
                point = {"x": x + dx * step / 10, "y": y + dy * step / 10}
                touch.send(
                    "Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [point]}
                )
                self.page.wait_for_timeout(16)
            touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

        # Up and down turn the page, and leave no drawing behind.
        swipe(0, -100)
        position.to_have_text(re.compile(r"^2 / "))
        self._expect(".compare-filmstrip-label >> nth=0").not_to_have_text("Square")
        expect(boards).to_have_count(4, timeout=60_000)
        painted.to_have_count(0)
        swipe(0, 100)
        position.to_have_text(re.compile(r"^1 / "))
        self._expect(".compare-filmstrip-label >> nth=0").to_have_text("Square")
        expect(boards).to_have_count(4, timeout=60_000)
        painted.to_have_count(0)

        # Sideways still draws, and a drawing keeps its wall.
        swipe(60, 0)
        painted.to_have_count(1)
        swipe(0, -100)
        self.page.wait_for_timeout(400)
        position.to_have_text(re.compile(r"^1 / "))
        painted.to_have_count(1)
        self._expect_clean_console()

    def test_pinching_zooms_the_enlarged_board_and_not_the_page(self) -> None:
        self.page.set_viewport_size({"width": 390, "height": 844})
        touch = self.page.context.new_cdp_session(self.page)
        touch.send("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 2})
        self._open_wall_at_rest()
        self._select_compare_board(0)
        slot = self.page.locator(".is-hero .compare-filmstrip-slot")
        svg = slot.locator("svg.compare-thumb")
        painted = self._expect(".compare-filmstrip-board.is-painted")
        shared = sorted(self._board_cells(0))
        self.page.get_by_role("button", name="Draw cells", exact=True).click()
        box = slot.bounding_box()
        assert box is not None
        left, top, wide = box["x"], box["y"], box["width"]
        x, y = left + wide / 2, top + box["height"] / 2

        def view() -> list[float]:
            return [float(part) for part in str(svg.get_attribute("viewBox")).split()]

        def send(kind: str, *points: tuple[float, float]) -> None:
            fingers = [{"x": px, "y": py, "id": at} for at, (px, py) in enumerate(points)]
            touch.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": fingers})

        def pinch(start: float, end: float, dx: float = 0) -> None:
            """Two fingers this far from their middle, which moves by `dx`."""
            send("touchStart", (x - start, y))
            send("touchStart", (x - start, y), (x + start, y))
            for step in range(1, 11):
                apart = start + (end - start) * step / 10
                middle = x + dx * step / 10
                send("touchMove", (middle - apart, y), (middle + apart, y))
                self.page.wait_for_timeout(16)
            send("touchEnd")

        # Spreading twice as far shows half as much, and draws nothing.
        whole = view()
        pinch(40, 80)
        near = view()
        self.assertAlmostEqual(near[2], whole[2] / 2, delta=whole[2] * 0.02)
        self.assertEqual(sorted(self._board_cells(0)), shared)
        painted.to_have_count(0)

        # Moving both fingers takes the board along.
        pinch(60, 60, dx=30)
        moved = view()
        self.assertAlmostEqual(moved[2], near[2], delta=near[2] * 0.02)
        self.assertAlmostEqual(moved[0], near[0] - 30 * near[2] / wide, delta=near[2] * 0.02)
        pinch(80, 40)
        self.assertGreater(view()[2], near[2] * 1.5)
        self.assertEqual(sorted(self._board_cells(0)), shared)
        painted.to_have_count(0)
        self.assertEqual(self.page.evaluate("visualViewport.scale"), 1)

        # One finger still draws.
        send("touchStart", (x - 40, y - 40))
        send("touchMove", (x + 40, y - 40))
        send("touchEnd")
        painted.to_have_count(1)
        self._expect_clean_console()

    def test_all_tilings_sorts_a_run_by_outcome_and_chooses_the_wall(self) -> None:
        self._open_wall_at_rest()
        self.page.select_option(
            'select[aria-label="Featured wall"]', label="Life is tuned to the square"
        )
        self._expect(".compare-filmstrip-label >> nth=1").to_have_text("Hexagonal", timeout=60_000)
        self.page.click(".compare-tilings-open")
        self._expect('.compare-atlas-scroll[aria-busy="false"]').to_be_visible(timeout=60_000)

        # The square grid is the only one where the R-pentomino is still going.
        changing = self.page.get_by_role("region", name="Keeps changing")
        expect(changing.locator(".compare-atlas-name")).to_have_text(["Square"])
        settles = self.page.get_by_role("region", name="Settles")
        self.assertGreater(settles.locator(".compare-atlas-card").count(), 10)
        dies_out = self.page.get_by_role("region", name="Dies out")
        self.assertGreater(dies_out.locator(".compare-atlas-card").count(), 30)
        self._expect('.compare-atlas-pick[aria-pressed="true"]').to_have_count(4)

        # A closer look leaves the wall alone, and goes back to the same card.
        square = self.page.locator('.compare-atlas-card[data-geometry="square"]')
        square.locator(".compare-atlas-look").click()
        close_view = self._expect(".compare-atlas-close")
        close_view.to_be_visible()
        close_view.to_contain_text("Still changing at 60")
        box = self.page.locator(".compare-atlas-close-board canvas").bounding_box()
        assert box is not None
        self.assertAlmostEqual(box["width"], box["height"], delta=1)
        self.assertGreater(box["width"], 300)
        self.page.keyboard.press("Escape")
        close_view.not_to_be_visible()
        expect(square.locator(".compare-atlas-look")).to_be_focused()

        # Swap one tiling for another; the wall behind follows.
        self.page.click('.compare-atlas-card[data-geometry="hex"] .compare-atlas-pick')
        self.page.fill(".compare-atlas-search", "cairo")
        self.page.locator(".compare-atlas-pick").first.click()
        self._expect(".compare-atlas-tray .compare-atlas-chip").to_have_count(4)
        # The undo message is up, and leaves the way back to the wall clear.
        self._expect(".compare-history-snackbar").to_be_visible()
        self.page.locator(".compare-atlas-done").click(trial=True, timeout=2_000)
        # Undo works here too, and leaves every tiling playing.
        play = self._expect('.compare-filmstrip-btn[title="Play / pause"]')
        self.page.locator(".compare-atlas-done").focus()
        self.page.keyboard.press("Control+z")
        self._expect(".compare-atlas-tray .compare-atlas-chip").to_have_count(3)
        play.to_contain_text("Pause")
        self.page.locator(".compare-atlas-pick").first.click()
        self._expect(".compare-atlas-tray .compare-atlas-chip").to_have_count(4)
        self.page.click(".compare-atlas-done")
        self._expect(".compare-atlas").not_to_be_visible()
        play.to_contain_text("Pause", timeout=60_000)
        self._expect(".compare-filmstrip-label").to_have_count(4, timeout=60_000)
        labels = self.page.locator(".compare-filmstrip-label").all_inner_texts()
        self.assertNotIn("Hexagonal", labels)
        self.assertTrue(any("Cairo" in label for label in labels), labels)

        # From a closer look, the Lab opens a tiling the wall did not have,
        # at the generation on screen. Back returns to the wall.
        self.page.click(".compare-tilings-open")
        self.page.fill(".compare-atlas-search", "rhombille")
        self.page.locator(
            '.compare-atlas-card[data-geometry="rhombille"] .compare-atlas-look'
        ).click()
        self.page.click('.compare-filmstrip-btn[title="Play / pause"]')
        play.to_contain_text("Play")
        generation = self.page.locator(".compare-filmstrip-counter").inner_text()
        self.page.get_by_role("button", name="Open in the Lab").click()
        self._expect(".compare-atlas").not_to_be_visible()
        self._expect(".is-hero .compare-filmstrip-label").to_have_text("Rhombille", timeout=60_000)
        self._expect(".compare-filmstrip-counter").to_have_text(generation)
        self.assertIn("focus=rhombille", self.page.url)
        self.page.go_back()
        self._expect(".is-hero").to_have_count(0)
        self._expect(".compare-filmstrip-label").to_have_count(5)
        self._expect_clean_console()

    def test_a_full_phone_wall_swaps_a_tiling_out_for_the_lab(self) -> None:
        self.page.set_viewport_size({"width": 360, "height": 640})
        self._open_wall_at_rest()
        names = self.page.locator(".compare-filmstrip-label")
        expect(names).to_have_count(4, timeout=60_000)
        before = names.all_inner_texts()
        # A drawing on the board that leaves comes back with it.
        self.page.locator(".compare-filmstrip-board .compare-filmstrip-slot").first.click()
        painted = self._expect(".compare-filmstrip-board.is-painted")
        painted.to_have_count(1)

        self.page.click(".compare-tilings-open")
        self.page.fill(".compare-atlas-search", "rhombille")
        self.page.locator(
            '.compare-atlas-card[data-geometry="rhombille"] .compare-atlas-look'
        ).click()
        self.page.get_by_role("button", name="Open in the Lab").click()
        swaps = self.page.get_by_role("group", name="Open it in place of")
        expect(swaps.get_by_role("button")).to_have_count(4)
        for swap in swaps.get_by_role("button").all():
            # A fraction of a pixel can be cut off where the list scrolls.
            expect(swap).to_be_in_viewport(ratio=0.95)
        swaps.get_by_role("button", name=before[0], exact=True).click()

        self._expect(".compare-atlas").not_to_be_visible()
        self._expect(".is-hero .compare-filmstrip-label").to_have_text("Rhombille", timeout=60_000)
        expect(names).to_have_count(4)
        self.assertNotIn(before[0], names.all_inner_texts())
        undo = self.page.locator(".compare-history-snackbar button")
        undo.click()
        expect(names).to_have_text(before, timeout=60_000)
        painted.to_have_count(1)
        self._expect_clean_console()

    def test_bare_url_lands_on_wall_and_autoplays_demo_once(self) -> None:
        # The comparison wall is the landing view; a first visit autoplays the
        # curated featured demo, and the demo-seen flag makes it a one-time event.
        self.goto_page(f"{self.host.base_url}/", wait_until="load")

        self._expect(".wall-page").to_be_visible()
        # The featured demo builds the live side-by-side (four curated tilings);
        # the aperiodic boards take a few seconds to construct.
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        demo_seen = self.page.evaluate(
            """() => {
                try {
                    const raw = window.localStorage.getItem("cellular-automaton-lab.compare.v1");
                    return typeof JSON.parse(raw).demoSeenAt === "number";
                } catch {
                    return false;
                }
            }"""
        )
        self.assertTrue(demo_seen)

        # A second landing stays on the wall with the same participants loaded,
        # but paused mid-run instead of autoplaying over the user again.
        self.reload_page(wait_until="load")
        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        self._expect('.compare-filmstrip-btn[title="Play / pause"]').to_contain_text("Play")
        self._expect(".compare-filmstrip-counter").to_have_text("gen 5")

        # The boards fill the height up to a point, and the run starts over
        # before one goes empty.
        box = self.page.locator(".compare-filmstrip-board").first.bounding_box()
        assert box is not None
        self.assertGreater(box["height"], box["width"] * 0.9)
        self.assertLess(box["height"], box["width"] * 1.6)
        self.page.click('.compare-filmstrip-btn[title="Fast-forward to the end of the run"]')
        self._expect('[aria-busy="true"]').to_have_count(0)
        for count in self.page.locator(".compare-filmstrip-count").all_text_contents():
            self.assertRegex(count, r"^[1-9]\d* live$")

    def test_a_refresh_keeps_your_wall_and_drawings(self) -> None:
        self._open_wall_at_rest()
        labels = self.page.locator(".compare-filmstrip-label")
        expect(labels).to_have_count(4, timeout=60_000)
        boards = self.page.locator(".compare-filmstrip-board")
        painted = self._expect(".compare-filmstrip-board.is-painted")
        counter = self.page.locator(".compare-filmstrip-counter")

        # Two drawings on one board, generations apart, and one on another.
        slot = boards.nth(1).locator(".compare-filmstrip-slot")
        slot.click(position={"x": 60, "y": 60})
        for _ in range(3):
            self.page.keyboard.press("ArrowRight")
        slot.click(position={"x": 90, "y": 60})
        boards.nth(2).locator(".compare-filmstrip-slot").click(position={"x": 60, "y": 60})
        painted.to_have_count(2)
        self.page.keyboard.press("ArrowRight")
        # Without the last board it is a wall of the user's own.
        boards.nth(3).locator(".compare-filmstrip-board-chrome").click()
        self.page.get_by_role("button", name=re.compile("^Remove selected")).click()
        expect(labels).to_have_count(3)

        def shown() -> list[object]:
            return [
                labels.all_inner_texts(),
                counter.inner_text(),
                self.page.locator(".compare-filmstrip-count").all_inner_texts(),
            ]

        before = shown()
        # Refreshing twice in a row must not lose it either.
        for _ in range(2):
            self.reload_page(wait_until="load")
            expect(labels).to_have_count(3, timeout=60_000)
            painted.to_have_count(2, timeout=60_000)
            expect(counter).to_have_text(str(before[1]))
            self.assertEqual(shown(), before)
        # Before the second drawing, the first one is still what the board shows.
        for _ in range(2):
            self.page.keyboard.press("ArrowLeft")
        rewound = shown()
        self.reload_page(wait_until="load")
        painted.to_have_count(2, timeout=60_000)
        expect(counter).to_have_text(str(rewound[1]))
        self.assertEqual(shown(), rewound)

        # An enlarged board stays enlarged, and a drawing can still be given up.
        boards.nth(1).locator(".compare-filmstrip-board-chrome").click()
        self._expect(".is-hero.is-painted").to_have_count(1)
        self.reload_page(wait_until="load")
        self._expect(".is-hero.is-painted").to_have_count(1, timeout=60_000)
        self.page.locator(".is-hero").get_by_role("button", name="Rejoin").click()
        painted.to_have_count(1)

        # Another tab, or a new visit, starts on the featured wall.
        visit = self.context.new_page()
        visit.goto(f"{self.host.base_url}/", wait_until="load")
        expect(visit.locator(".compare-filmstrip-label")).to_have_count(4, timeout=60_000)
        visit.close()
        self._expect_clean_console()

    def test_a_refresh_keeps_a_shared_board_as_it_was_edited(self) -> None:
        self._open_wall_at_rest()
        slot = self.page.locator(".compare-filmstrip-board .compare-filmstrip-slot").first
        self._select_compare_board(0)
        slot.click(position={"x": 60, "y": 60})
        self._expect(".is-hero.is-painted").to_have_count(1)
        self.page.context.grant_permissions(["clipboard-read", "clipboard-write"])
        tools = self.page.locator(".compare-board-actions")
        tools.locator("summary").click()
        tools.get_by_role("button", name="Copy link").click()
        self._expect(".compare-status").to_contain_text("Copied a link")
        link = str(self.page.evaluate("navigator.clipboard.readText()"))

        # The link is newer than the wall this tab had, so it opens.
        self.page.goto("about:blank")
        self.goto_page(link, wait_until="load")
        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1, timeout=60_000)
        self._expect(".compare-status").to_contain_text("Opened a pattern", timeout=60_000)
        shared = sorted(self._board_cells(0))
        # A cell by name: opening the link may still be zooming out to show it all.
        self.page.locator('.is-hero [data-cell-id="c:20:20"]').click()
        edited = sorted(self._board_cells(0))
        self.assertNotEqual(edited, shared)

        # Refreshed, the address still names the link, but the drawing on it is newer.
        self.assertIn("share=", self.page.url)
        self.reload_page(wait_until="load")
        self._expect(".is-hero.is-painted").to_have_count(1, timeout=60_000)
        self._expect(".compare-status").to_contain_text("Filmstrip ready")
        self.assertEqual(sorted(self._board_cells(0)), edited)
        self._expect_clean_console()

    def test_lab_deep_link_enlarges_a_board_of_the_wall(self) -> None:
        self.goto_page(f"{self.host.base_url}/#/lab", wait_until="load")

        self._expect(".compare-filmstrip-board.is-hero").to_have_count(1, timeout=60_000)
        self.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        self._expect(".compare-paint-tools").to_be_visible()

    def test_wall_button_navigates_from_lab_to_wall(self) -> None:
        self._open_wall("#/lab")

        self._expect(".wall-page").to_be_visible()
        # The Lab route tab enlarges a board of the wall.
        self.page.click("#open-lab-btn")
        self.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")

    def test_wall_undo_cancels_a_pending_membership_request(self) -> None:
        self._open_wall()
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        initial_labels = self.page.locator(".compare-filmstrip-label").all_text_contents()
        self._remove_selected_compare_board(0)
        self._expect(".compare-filmstrip-board").to_have_count(3)

        held_routes: list[Any] = []

        def hold_membership_update(route: Any) -> None:
            held_routes.append(route)

        # A tiling new to the wall downloads its board, and that download is held.
        self.page.route("**/wall-data/**", hold_membership_update)
        self.page.locator(".compare-filmstrip-add").click()
        # A tiling that was never on the wall, so its board is not downloaded yet.
        new_choice = next(
            choice
            for choice in self.page.locator(".compare-board-tiling-choice:not(:disabled)").all()
            if (choice.get_attribute("title") or "").removeprefix("Add ") not in initial_labels
        )
        new_choice.click()
        for _ in range(100):
            if held_routes:
                break
            self.page.wait_for_timeout(25)
        self.assertEqual(len(held_routes), 1)
        expect(self.page.locator(".compare-history-action")).to_have_text("Undo")

        self.page.locator(".wall-page").focus()
        self.page.keyboard.press("Control+z")
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        expect(self.page.locator(".compare-history-action")).to_have_text("Redo", timeout=60_000)
        self.assertEqual(
            self.page.locator(".compare-filmstrip-label").all_text_contents(),
            initial_labels,
        )

        # Release the intercepted request after cancellation. Chromium may
        # suppress the response event entirely for the already-aborted fetch;
        # either way, the route can no longer replace the restored wall or
        # create a history entry. The unit suite separately resolves an
        # aborted backend promise to cover that late-settlement path.
        held_routes[0].continue_()
        self.page.wait_for_timeout(500)
        self.assertEqual(
            self.page.locator(".compare-filmstrip-label").all_text_contents(),
            initial_labels,
        )
        expect(self.page.locator(".compare-history-action")).to_have_text("Redo")
        self.page.unroute("**/wall-data/**", hold_membership_update)

        unexpected_console = [
            message
            for message in self.console_messages
            if message.startswith("[console:error]") or message.startswith("[pageerror]")
        ]
        self.assertEqual(unexpected_console, [])

    def test_cold_start_is_quick(self) -> None:
        self._open_wall()
        measurement = self.page.evaluate("() => window.__appStartupMs")
        if not isinstance(measurement, (int, float)):
            raise AssertionError(f"invalid startup measurement: {measurement!r}")
        self.assertLessEqual(measurement, 5_000)

    def test_compare_run_link_restores_the_wall(self) -> None:
        # A #/compare&run= link restores the run it names, here a single board.
        self._open_wall()
        fragment = _encode_compare_run_fragment(
            {
                "seed": "101",
                "rule": "conway",
                "traversal": "bfs",
                "frames": 12,
                "grid_size": 8,
                "geometries": ["square"],
            }
        )
        self.page.evaluate("(hash) => { window.location.hash = hash; }", f"#/compare&{fragment}")

        self._expect(".wall-page").to_be_visible()
        self._expect(".compare-seedbits input.compare-field").to_have_value("101")
        self._expect(".compare-filmstrip-board").to_have_count(1, timeout=60_000)
        self._expect(".compare-filmstrip-label").to_have_text("Square")

    def test_a_damaged_run_link_shows_the_usual_wall_and_says_why(self) -> None:
        self._open_wall("#/compare&run=v1.garbage")
        self._expect(".compare-filmstrip-board").to_have_count(4, timeout=60_000)
        self._expect(".compare-status").to_contain_text("damaged or incomplete")
        self.assertEqual(self.page.evaluate("() => window.location.hash"), "#/compare")
        self._expect('.compare-filmstrip-btn[title="Play / pause"]').to_contain_text("Play")

    def test_saved_compare_run_persists_across_reload(self) -> None:
        # Saving a run writes it to localStorage, so it is still listed after a reload.
        self._open_wall()
        self._expect(".wall-page").to_be_visible()

        run_name = "Smoke run"
        # The config sheet opens on demand, so reach the Saved tab through the
        # More menu whenever the sheet is collapsed.
        saved_tab = self.page.locator("#compare-config-tab-saved")
        if not saved_tab.is_visible():
            self._open_from_more("Configure the run")
        saved_tab.click()
        # Every tab and control fits the panel at its usual width.
        sheet = self.page.locator(".compare-config-sheet")
        sheet_box = sheet.bounding_box()
        assert sheet_box is not None
        controls = sheet.locator(
            ".compare-config-tab, .compare-saved button, .compare-saved select, .compare-saved input"
        )
        self.assertEqual(controls.count(), 14)
        for control in controls.all():
            box = control.bounding_box()
            assert box is not None
            self.assertGreaterEqual(box["x"], sheet_box["x"])
            self.assertLessEqual(box["x"] + box["width"], sheet_box["x"] + sheet_box["width"])
        self.page.fill('input[aria-label="Saved run name"]', run_name)
        self.page.get_by_role("button", name="Save run", exact=True).click()
        self._expect(".compare-status").to_contain_text("Saved run")

        saved_run_names = self.page.evaluate(
            """() => {
                const raw = window.localStorage.getItem("cellular-automaton-lab.compare.v1");
                if (!raw) {
                    return [];
                }
                try {
                    return (JSON.parse(raw).runs || []).map((run) => run.name);
                } catch {
                    return [];
                }
            }"""
        )
        self.assertIn(run_name, saved_run_names)

        self.reload_page(wait_until="load")

        # The wall is the landing view, so the reload lands straight back on it.
        self._expect(".wall-page").to_be_visible()
        saved_tab = self.page.locator("#compare-config-tab-saved")
        if not saved_tab.is_visible():
            self._open_from_more("Configure the run")
        saved_tab.click()
        self._expect('select[aria-label="Saved compare runs"]').to_contain_text(run_name)


class StaticSiteTests(BrowserAppTestCase):
    page_viewport: ClassVar[ViewportSize | None] = {"width": 1280, "height": 900}

    def test_every_route_runs_from_the_downloaded_tilings(self) -> None:
        self.page.goto(f"{self.host.base_url}/", wait_until="load")

        status = cast(Any, expect(self.page.locator(".compare-status")))
        status.to_contain_text("Playing 4 tilings")
        cast(Any, expect(self.page.locator(".compare-filmstrip-slot svg"))).to_have_count(4)

        # So is another wall: other tilings, size, and rule, from a shared link.
        run = {
            "seed": "",
            "rule": "conway",
            "traversal": "bfs",
            "grid_size": 9,
            "frames": 12,
            "geometries": ["hex", "stein-14-pentagonal", "spectre"],
            "pattern": "acorn",
        }
        body = base64.urlsafe_b64encode(json.dumps(run).encode()).decode().rstrip("=")
        self.page.goto("about:blank")
        self.page.goto(f"{self.host.base_url}/#/compare&run=v1.{body}", wait_until="load")
        cast(Any, expect(self.page.locator(".compare-filmstrip-slot svg"))).to_have_count(3)
        status.to_contain_text("3 tilings")

        cast(Any, expect(self.page.locator("#app-startup-error"))).to_be_hidden()

        # A patch tiling at another depth than the wall's, as an old link may name.
        shallow = {
            **run,
            "geometries": ["penrose-p3-rhombs"],
            "board_sizes": {"penrose-p3-rhombs": {"width": 3, "height": 3, "patch_depth": 3}},
        }
        body = base64.urlsafe_b64encode(json.dumps(shallow).encode()).decode().rstrip("=")
        self.page.goto("about:blank")
        self.page.goto(f"{self.host.base_url}/#/compare&run=v1.{body}", wait_until="load")
        # Penrose P3 has 66 rhombs at depth 3, against 1146 at the wall's depth.
        cells = self.page.locator(".compare-filmstrip-board polygon[data-cell-id]")
        cast(Any, expect(cells)).to_have_count(66)

        # The Lab is the wall with a board enlarged, and the earlier editor's
        # address opens it too.
        self.page.evaluate("() => { window.location.hash = '#/lab'; }")
        cast(Any, expect(self.page.locator(".compare-filmstrip-board.is-hero"))).to_have_count(1)
        self.page.goto("about:blank")
        self.page.goto(f"{self.host.base_url}/#/editor", wait_until="load")
        self.page.wait_for_function("() => window.location.hash.startsWith('#/lab&focus=')")
        cast(Any, expect(self.page.locator(".compare-filmstrip-board.is-hero"))).to_have_count(1)
        cast(Any, expect(self.page.locator("#app-startup-error"))).to_be_hidden()

    def test_a_failed_download_says_so(self) -> None:
        self.context.route("**/wall-data/index.json", lambda route: route.abort())
        self.page.goto(f"{self.host.base_url}/", wait_until="load")

        cast(Any, expect(self.page.locator(".wall-page"))).to_contain_text(
            "The tilings could not be downloaded."
        )


if __name__ == "__main__":
    unittest.main()
