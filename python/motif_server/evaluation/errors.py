"""Stable error codes for evaluation operations."""

from __future__ import annotations


class EvaluationError(Exception):
    """An evaluation failure with a machine-readable code."""

    def __init__(self, message: str, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
