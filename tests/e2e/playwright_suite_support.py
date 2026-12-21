"""The browser suites: which tests each one runs, and how to build it."""

import inspect
import sys
import unittest
from dataclasses import asdict, dataclass
from pathlib import Path

try:
    from tests.e2e.playwright_case_suite import CellularAutomatonUITests, StaticSiteTests
except ModuleNotFoundError:
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from tests.e2e.playwright_case_suite import CellularAutomatonUITests, StaticSiteTests


COMPARE_WORKBENCH_TEST_METHODS = (
    "test_shell_menu_navigates_and_exposes_workspace_actions",
    "test_wall_bar_edits_the_run_at_both_widths",
    "test_compare_resizable_layout_persists_resets_and_preserves_narrow_drawers",
    "test_compare_tabs_and_selected_actions_preserve_order_focus_and_toolbelt",
    "test_compare_wall_history_restores_membership_playback_and_shortcuts",
)

# Each feature suite runs one test class, and together they run every test.
PLAYWRIGHT_FEATURE_CASES: dict[str, type[unittest.TestCase]] = {
    "wall": CellularAutomatonUITests,
    "site": StaticSiteTests,
}
PLAYWRIGHT_FEATURE_NAMES = tuple(PLAYWRIGHT_FEATURE_CASES)


@dataclass(frozen=True)
class PlaywrightSuiteDefinition:
    name: str
    label: str
    module: str
    env: tuple[tuple[str, str], ...] = ()

    def payload(self) -> dict[str, object]:
        payload = asdict(self)
        payload["env"] = dict(self.env)
        return payload


def should_skip_playwright_under_discovery(pattern: str | None) -> bool:
    return pattern is not None


def _test_id(case_cls: type[unittest.TestCase], name: str) -> str:
    return f"{case_cls.__name__}.{name}"


def _case_test_names(case_cls: type[unittest.TestCase]) -> list[str]:
    return sorted(
        _test_id(case_cls, name)
        for name, _member in inspect.getmembers(case_cls, predicate=callable)
        if name.startswith("test_")
    )


def iter_playwright_test_names() -> list[str]:
    return sorted(
        name
        for case_cls in PLAYWRIGHT_FEATURE_CASES.values()
        for name in _case_test_names(case_cls)
    )


def iter_playwright_feature_test_names(feature_name: str) -> list[str]:
    if feature_name not in PLAYWRIGHT_FEATURE_CASES:
        raise ValueError(f"Unknown Playwright feature suite '{feature_name}'.")
    return _case_test_names(PLAYWRIGHT_FEATURE_CASES[feature_name])


def iter_compare_workbench_test_names() -> list[str]:
    return [
        _test_id(CellularAutomatonUITests, method_name)
        for method_name in COMPARE_WORKBENCH_TEST_METHODS
    ]


def _playwright_suite_definitions() -> dict[str, PlaywrightSuiteDefinition]:
    definitions = {
        "all": PlaywrightSuiteDefinition(
            name="all", label="All browser suites", module="tests.e2e.test_playwright_all"
        ),
        "compare_workbench": PlaywrightSuiteDefinition(
            name="compare_workbench",
            label="Compare workbench regression gate",
            module="tests.e2e.test_playwright_compare_workbench",
        ),
    }
    for feature_name in PLAYWRIGHT_FEATURE_NAMES:
        definitions[feature_name] = PlaywrightSuiteDefinition(
            name=feature_name,
            label=f"{feature_name} browser suite",
            module=f"tests.e2e.test_playwright_{feature_name}",
        )
    return definitions


def iter_public_playwright_suite_names() -> list[str]:
    return list(_playwright_suite_definitions())


def resolve_playwright_suite_definition(suite_name: str) -> PlaywrightSuiteDefinition:
    definitions = _playwright_suite_definitions()
    if suite_name not in definitions:
        raise ValueError(f"Unknown Playwright suite '{suite_name}'.")
    return definitions[suite_name]


def playwright_suite_manifest_payload() -> list[dict[str, object]]:
    return [definition.payload() for definition in _playwright_suite_definitions().values()]


def build_named_playwright_suite(test_ids: list[str]) -> unittest.TestSuite:
    cases = {case_cls.__name__: case_cls for case_cls in PLAYWRIGHT_FEATURE_CASES.values()}
    suite = unittest.TestSuite()
    for test_id in test_ids:
        case_name, method_name = test_id.split(".", 1)
        suite.addTest(cases[case_name](method_name))
    return suite


def build_playwright_suite() -> unittest.TestSuite:
    return build_named_playwright_suite(iter_playwright_test_names())


def build_compare_workbench_playwright_suite() -> unittest.TestSuite:
    return build_named_playwright_suite(iter_compare_workbench_test_names())


def build_playwright_feature_suite(feature_name: str) -> unittest.TestSuite:
    return build_named_playwright_suite(iter_playwright_feature_test_names(feature_name))
