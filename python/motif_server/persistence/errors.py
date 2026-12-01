"""Persistence failures returned as JSON by the stdlib CLI."""

from __future__ import annotations


class PersistenceError(Exception):
    """A store failure with a stable machine-readable code."""

    def __init__(self, message: str, code: str = "error") -> None:
        super().__init__(message)
        self.message = message
        self.code = code


class HashMismatchError(PersistenceError):
    """Bytes, a declared digest, or an existing object do not agree."""

    def __init__(self, message: str) -> None:
        super().__init__(message, "hash_mismatch")


class BusyDatabaseError(PersistenceError):
    """SQLite stayed busy until the busy timeout elapsed."""

    def __init__(self, message: str = "database is busy") -> None:
        super().__init__(message, "busy")
