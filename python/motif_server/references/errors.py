"""Stable error codes for reference import and segmentation jobs."""

from __future__ import annotations


class ReferenceError(Exception):
    """A reference/imaging failure with a machine-readable code for job receipts."""

    def __init__(self, message: str, code: str) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
