"""Filesystem layout for the Motif project store."""

from __future__ import annotations

from pathlib import Path

from motif_server.persistence.errors import PersistenceError

OBJECTS_PREFIX = "objects/sha256"


def resolve_project_root(project_root: Path | str) -> Path:
    if isinstance(project_root, Path):
        raw = project_root
    elif isinstance(project_root, str) and project_root.strip() != "":
        raw = Path(project_root).expanduser()
    else:
        raise PersistenceError("projectRoot is required", "invalid_request")
    root = raw.resolve()
    if not root.is_dir():
        raise PersistenceError("projectRoot is not a directory", "invalid_request")
    return root


def motif_directory(project_root: Path) -> Path:
    return project_root / ".motif"


def database_path(project_root: Path) -> Path:
    return motif_directory(project_root) / "motif.sqlite"


def cache_directory(project_root: Path) -> Path:
    return motif_directory(project_root) / "cache"


def legacy_index_path(project_root: Path) -> Path:
    return cache_directory(project_root) / "index.json"


def migration_receipt_path(project_root: Path) -> Path:
    return cache_directory(project_root) / "migration-receipt.json"


def object_relative_path(digest: str) -> str:
    return f"{OBJECTS_PREFIX}/{digest[:2]}/{digest}"


def object_absolute_path(project_root: Path, digest: str) -> Path:
    motif = motif_directory(project_root)
    candidate = motif / "objects" / "sha256" / digest[:2] / digest
    return assert_inside_motif(motif, candidate)


def assert_inside_motif(motif: Path, candidate: Path) -> Path:
    """Reject a path that resolves outside ``<project>/.motif``."""
    root = motif.resolve()
    resolved = candidate.resolve()
    if resolved != root and root not in resolved.parents:
        raise PersistenceError("path escapes .motif", "invalid_path")
    return resolved
