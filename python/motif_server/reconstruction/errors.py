"""Stable error codes for reconstruction / study.generate jobs."""

from __future__ import annotations


class ReconstructionError(Exception):
    """A study failure with a machine-readable code for job receipts."""

    def __init__(self, message: str, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
