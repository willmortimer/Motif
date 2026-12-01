"""Loopback bind policy. The API refuses every other host."""

from __future__ import annotations

LOOPBACK_HOST = "127.0.0.1"


class BindHostError(ValueError):
    def __init__(self, host: str) -> None:
        super().__init__(f'Motif binds to {LOOPBACK_HOST} only. Refusing host "{host}".')
        self.host = host


def require_loopback_host(host: str) -> str:
    if host != LOOPBACK_HOST:
        raise BindHostError(host)
    return LOOPBACK_HOST
