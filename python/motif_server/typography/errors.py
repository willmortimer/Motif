"""Stable error codes for typography registration and export."""

from __future__ import annotations


class TypographyError(Exception):
    """A typography failure with a machine-readable code."""

    def __init__(self, message: str, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
