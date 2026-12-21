from __future__ import annotations

import argparse

from tools import (
    dead_code_audit,
    generated_check,
    release_check,
    run_python_style,
)
from tools.cli_support import add_passthrough_command
from tools.command_docs import command_doc
from tools.tools_docs import build_parser as tools_docs_parser
from tools.tools_docs import main as tools_docs_main


def register(subparsers: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    add_passthrough_command(
        subparsers,
        name="dead-code",
        doc=command_doc("repo", "dead-code"),
        target_main=dead_code_audit.main,
        parser_factory=dead_code_audit.build_parser,
    )
    add_passthrough_command(
        subparsers,
        name="python-style",
        doc=command_doc("repo", "python-style"),
        target_main=run_python_style.main,
        parser_factory=run_python_style.build_parser,
    )
    add_passthrough_command(
        subparsers,
        name="tools-docs",
        doc=command_doc("repo", "tools-docs"),
        target_main=tools_docs_main,
        parser_factory=tools_docs_parser,
    )
    add_passthrough_command(
        subparsers,
        name="generated-check",
        doc=command_doc("repo", "generated-check"),
        target_main=generated_check.main,
        parser_factory=generated_check.build_parser,
    )
    add_passthrough_command(
        subparsers,
        name="release-check",
        doc=command_doc("repo", "release-check"),
        target_main=release_check.main,
        parser_factory=release_check.build_parser,
    )
