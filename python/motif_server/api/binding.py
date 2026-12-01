"""Registered project, loopback host, and mutation session checks."""

from __future__ import annotations

import hmac
import os
import secrets
from pathlib import Path

from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root

MAX_BODY_BYTES = 1024 * 1024
LOOPBACK_HOST_NAMES = frozenset({"127.0.0.1", "localhost", "::1", "testserver"})
_MUTATION_PATHS = frozenset({
    "/api/v1/recipes/export",
    "/api/v1/identity/export",
})


def project_allowlist(project_root: Path) -> tuple[Path, ...]:
    """Registered root plus any extra directories in MOTIF_PROJECT_ALLOWLIST."""
    roots = [project_root.resolve()]
    raw = os.environ.get("MOTIF_PROJECT_ALLOWLIST", "")
    for part in raw.split(os.pathsep):
        trimmed = part.strip()
        if trimmed == "":
            continue
        candidate = Path(trimmed).expanduser().resolve()
        if candidate.is_dir() and candidate not in roots:
            roots.append(candidate)
    return tuple(roots)


def new_session_token() -> str:
    configured = os.environ.get("MOTIF_SESSION_TOKEN", "").strip()
    if configured != "":
        return configured
    return secrets.token_urlsafe(32)


def host_name(host_header: str) -> str:
    value = host_header.strip().lower()
    if value.startswith("["):
        end = value.find("]")
        return value[1:end] if end > 1 else value
    if value.count(":") == 1:
        return value.split(":", 1)[0]
    return value


def host_is_loopback(host_header: str) -> bool:
    return host_name(host_header) in LOOPBACK_HOST_NAMES


def is_mutation(method: str, path: str) -> bool:
    if method.upper() != "POST":
        return False
    if path in _MUTATION_PATHS:
        return True
    return path.endswith("/adopt")


def session_matches(provided: str | None, expected: str) -> bool:
    if provided is None:
        return False
    return hmac.compare_digest(provided, expected)


def require_allowed_root(
    registered: Path,
    requested: Path | str,
    allowlist: tuple[Path, ...] | list[Path],
) -> Path:
    """Resolve ``requested`` only when it is the registered root or inside the allowlist."""
    candidate = resolve_project_root(requested)
    for allowed in allowlist:
        allowed_root = allowed.resolve()
        if candidate == allowed_root or _is_within(allowed_root, candidate):
            return candidate
    _ = registered
    raise PersistenceError(
        "projectRoot is outside the service allowlist",
        "project_forbidden",
    )


def _is_within(root: Path, candidate: Path) -> bool:
    try:
        candidate.relative_to(root)
    except ValueError:
        return False
    return True
