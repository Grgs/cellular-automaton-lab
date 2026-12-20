from __future__ import annotations

from collections.abc import Mapping


def locally_defined_exports(namespace: Mapping[str, object]) -> list[str]:
    """Derive ``__all__`` for a manifest module from its ``globals()``.

    Deriving it means a new geometry, kind, or tile-family constant cannot be
    forgotten in a hand-maintained list. Re-exported imports such as ``Literal``
    are left out; plain constants, locally defined classes and functions, and
    ``Literal[...]`` aliases (whose value's *type* lives in typing) are kept.
    """
    module_name = namespace["__name__"]
    return sorted(
        name
        for name, value in namespace.items()
        if not name.startswith("_")
        and (
            getattr(value, "__module__", None) in (None, module_name)
            or type(value).__module__ in {"typing", "typing_extensions"}
        )
    )
