"""Run one worker's share of a browser suite.

``python -m tools test e2e --jobs N`` starts N of these. Each worker owns its
browser and runtime host, so tests never share state across workers.
"""

from __future__ import annotations

import sys
import unittest
from collections.abc import Iterator


def _iter_tests(suite: unittest.TestSuite) -> Iterator[unittest.TestCase]:
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from _iter_tests(item)
        else:
            yield item


def select_worker_tests(
    suite: unittest.TestSuite,
    worker_index: int,
    worker_count: int,
) -> list[unittest.TestCase]:
    """Deal the suite out evenly, keeping each class together to launch it once."""
    if not 0 <= worker_index < worker_count:
        raise ValueError("worker_index must be within worker_count")
    tests = sorted(_iter_tests(suite), key=lambda test: type(test).__name__)
    return tests[worker_index::worker_count]


def main(argv: list[str]) -> int:
    module, worker_index, worker_count = argv
    suite = unittest.defaultTestLoader.loadTestsFromName(module)
    tests = select_worker_tests(suite, int(worker_index), int(worker_count))
    result = unittest.TextTestRunner(verbosity=0).run(unittest.TestSuite(tests))
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
