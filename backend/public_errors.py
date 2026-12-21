from __future__ import annotations


class PublicApiError(ValueError):
    """An expected error about the caller's input, with a message fit to show."""

    def __init__(self, public_message: str) -> None:
        self.public_message = public_message
        super().__init__(public_message)
