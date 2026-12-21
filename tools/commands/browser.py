from __future__ import annotations

import argparse

from tools import smoke_test_standalone
from tools.cli_support import add_passthrough_command
from tools.command_docs import command_doc


def register(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    add_passthrough_command(
        subparsers,
        name="smoke-standalone",
        doc=command_doc("browser", "smoke-standalone"),
        target_main=smoke_test_standalone.main,
        parser_factory=smoke_test_standalone.build_parser,
    )
