import unittest
from collections import Counter

from tests.e2e.playwright_suite_support import (
    COMPARE_WORKBENCH_TEST_METHODS,
    PLAYWRIGHT_FEATURE_NAMES,
    build_compare_workbench_playwright_suite,
    build_playwright_suite,
    iter_compare_workbench_test_names,
    iter_playwright_feature_test_names,
    iter_playwright_test_names,
    iter_public_playwright_suite_names,
    playwright_suite_manifest_payload,
)
from tests.e2e.playwright_worker import select_worker_tests


def _iter_suite_test_names(suite: unittest.TestSuite) -> list[str]:
    names: list[str] = []
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            names.extend(_iter_suite_test_names(item))
            continue
        names.append(item.id().rsplit(".", 2)[-2] + "." + item._testMethodName)
    return names


class PlaywrightSuiteIntegrityTests(unittest.TestCase):
    def test_public_suite_manifest_declares_every_runner_entrypoint(self) -> None:
        manifest = playwright_suite_manifest_payload()
        suite_names = [entry["name"] for entry in manifest]

        self.assertEqual(suite_names, iter_public_playwright_suite_names())
        self.assertEqual(suite_names, ["all", "compare_workbench", *PLAYWRIGHT_FEATURE_NAMES])

    def test_every_suite_module_loads(self) -> None:
        for entry in playwright_suite_manifest_payload():
            with self.subTest(suite=entry["name"]):
                unittest.defaultTestLoader.loadTestsFromName(str(entry["module"]))

    def test_compare_workbench_gate_covers_each_journey(self) -> None:
        expected = [
            f"CellularAutomatonUITests.{method_name}"
            for method_name in COMPARE_WORKBENCH_TEST_METHODS
        ]

        self.assertEqual(iter_compare_workbench_test_names(), expected)
        self.assertEqual(
            _iter_suite_test_names(build_compare_workbench_playwright_suite()),
            expected,
        )
        every_test = set(iter_playwright_test_names())
        self.assertTrue(set(expected) <= every_test)

    def test_default_playwright_loader_covers_every_browser_test(self) -> None:
        expected = iter_playwright_test_names()
        self.assertEqual(sorted(_iter_suite_test_names(build_playwright_suite())), expected)

    def test_parallel_workers_cover_every_browser_test_once(self) -> None:
        expected = iter_playwright_test_names()
        for worker_count in (1, 2, 6):
            dealt: list[str] = []
            for worker_index in range(worker_count):
                tests = select_worker_tests(build_playwright_suite(), worker_index, worker_count)
                self.assertTrue(tests)
                dealt.extend(_iter_suite_test_names(unittest.TestSuite(tests)))
            with self.subTest(worker_count=worker_count):
                self.assertEqual(Counter(dealt), Counter(expected))

    def test_feature_playwright_suites_cover_every_browser_test_once(self) -> None:
        expected = iter_playwright_test_names()
        feature_names: list[str] = []
        for feature_name in PLAYWRIGHT_FEATURE_NAMES:
            names = iter_playwright_feature_test_names(feature_name)
            self.assertTrue(names)
            feature_names.extend(names)

        self.assertEqual(Counter(feature_names), Counter(expected))


if __name__ == "__main__":
    unittest.main()
