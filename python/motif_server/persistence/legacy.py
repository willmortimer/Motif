"""Import ``.motif/cache/index.json`` as historical artifacts.

The legacy index stays on disk. A receipt at
``.motif/cache/migration-receipt.json`` is written only after the SQLite rows
commit. Nothing in this package writes ``index.json``.
"""

from __future__ import annotations

import json
import os
import secrets
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from motif_server.persistence.artifacts import PublishedObject, publish_object
from motif_server.persistence.cache_store import media_type_for_meta
from motif_server.persistence.connection import is_busy_error, open_project, rollback_quietly
from motif_server.persistence.errors import BusyDatabaseError, HashMismatchError, PersistenceError
from motif_server.persistence.jsonutil import canonical_json, sha256_hex, utc_now
from motif_server.persistence.layout import (
    cache_directory,
    legacy_index_path,
    migration_receipt_path,
    resolve_project_root,
)

_PROVENANCE_LISTS = (
    "inputArtifactHashes",
    "transitiveSourceHashes",
    "references",
    "fontHashes",
)
_PROVENANCE_OBJECTS = ("renderProfile", "parameters")


@dataclass
class _LegacyPlan:
    legacy_key: str
    disposition: str
    declared_hash: str
    legacy_path: str
    created_at: str
    meta: dict[str, Any]
    complete: bool
    data: bytes | None = None
    digest: str | None = None
    published: PublishedObject | None = None


def migrate_legacy_cache(project_root: Path | str) -> dict[str, Any]:
    """Import legacy cache objects and return the migration receipt.

    Idempotent once the receipt exists. Incomplete provenance is recorded on
    ``historical_imports`` and is not inserted as a live cache hit.
    """
    root = resolve_project_root(project_root)
    receipt_path = migration_receipt_path(root)
    if receipt_path.is_file():
        return _read_receipt(receipt_path)

    index_path = legacy_index_path(root)
    index_present, entries = _load_legacy_index(index_path)
    plans = [
        _plan_legacy_entry(cache_directory(root), key, entries[key])
        for key in sorted(entries)
    ]
    for plan in plans:
        if plan.disposition != "historical":
            continue
        if plan.data is None or plan.digest is None:
            raise PersistenceError(
                f"legacy entry {plan.legacy_key} is missing bytes",
                "invalid_legacy_index",
            )
        plan.published = publish_object(root, plan.data, expected_sha256=plan.digest)
    if any(plan.disposition == "historical" for plan in plans):
        _commit_historical(root, plans)

    if index_present and not index_path.is_file():
        raise PersistenceError(
            "legacy cache index was removed during migration",
            "invalid_legacy_index",
        )
    receipt = _receipt(index_present, plans)
    _atomic_write(receipt_path, (canonical_json(receipt) + "\n").encode("utf-8"))
    return receipt


def _load_legacy_index(path: Path) -> tuple[bool, dict[str, Any]]:
    if not path.exists():
        return False, {}
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise PersistenceError(
            f"legacy cache index is unreadable: {exc}",
            "invalid_legacy_index",
        ) from exc
    if not isinstance(parsed, dict):
        raise PersistenceError("legacy cache index must be a JSON object", "invalid_legacy_index")
    if parsed.get("version") != 1:
        raise PersistenceError("unsupported legacy cache index version", "invalid_legacy_index")
    entries = parsed.get("entries")
    if not isinstance(entries, dict):
        raise PersistenceError(
            "legacy cache index entries must be an object",
            "invalid_legacy_index",
        )
    return True, entries


def _plan_legacy_entry(cache_dir: Path, key: object, value: object) -> _LegacyPlan:
    if not isinstance(key, str) or key == "":
        raise PersistenceError("legacy cache key is invalid", "invalid_legacy_index")
    if not isinstance(value, dict):
        raise PersistenceError(f"legacy entry {key} is not an object", "invalid_legacy_index")
    declared = value.get("hash")
    legacy_path = value.get("path")
    created_at = value.get("createdAt")
    meta = value.get("meta", {})
    if not isinstance(declared, str) or declared == "":
        raise PersistenceError(f"legacy entry {key} is missing hash", "invalid_legacy_index")
    if not isinstance(legacy_path, str) or legacy_path == "":
        raise PersistenceError(f"legacy entry {key} is missing path", "invalid_legacy_index")
    if not isinstance(created_at, str) or created_at == "":
        raise PersistenceError(f"legacy entry {key} is missing createdAt", "invalid_legacy_index")
    if not isinstance(meta, dict):
        raise PersistenceError(f"legacy entry {key} meta must be an object", "invalid_legacy_index")

    object_path = _legacy_object_path(cache_dir, legacy_path, key)
    complete = _provenance_complete(meta)
    plan = _LegacyPlan(
        legacy_key=key,
        disposition="skipped-missing",
        declared_hash=declared,
        legacy_path=legacy_path,
        created_at=created_at,
        meta=meta,
        complete=complete,
    )
    if not object_path.is_file():
        return plan

    data = object_path.read_bytes()
    digest = sha256_hex(data)
    if digest != declared:
        raise HashMismatchError(
            f"legacy entry {key} hash {declared} does not match file sha256 {digest}"
        )
    plan.disposition = "historical"
    plan.data = data
    plan.digest = digest
    return plan


def _legacy_object_path(cache_dir: Path, relative: str, key: str) -> Path:
    if relative.startswith(("/", "\\")) or "\\" in relative:
        raise PersistenceError(
            f"legacy entry {key} path escapes the cache directory",
            "invalid_legacy_path",
        )
    parts = Path(relative).parts
    if ".." in parts or parts == ():
        raise PersistenceError(
            f"legacy entry {key} path escapes the cache directory",
            "invalid_legacy_path",
        )
    cache_root = cache_dir.resolve()
    candidate = (cache_dir / relative).resolve()
    if candidate != cache_root and cache_root not in candidate.parents:
        raise PersistenceError(
            f"legacy entry {key} path escapes the cache directory",
            "invalid_legacy_path",
        )
    return candidate


def _provenance_complete(meta: dict[str, Any]) -> bool:
    schema_version = meta.get("operationSchemaVersion")
    if isinstance(schema_version, bool) or not isinstance(schema_version, int):
        return False
    for name in _PROVENANCE_LISTS:
        if not isinstance(meta.get(name), list):
            return False
    for name in _PROVENANCE_OBJECTS:
        if not isinstance(meta.get(name), dict):
            return False
    arguments = meta.get("arguments", meta.get("resolvedArgs"))
    if not isinstance(arguments, dict):
        return False
    versions = meta.get("rendererVersions")
    if not isinstance(versions, (dict, str)):
        return False
    return isinstance(meta.get("environmentIdentity"), str)


def _commit_historical(project_root: Path, plans: list[_LegacyPlan]) -> None:
    conn = open_project(project_root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            created_at = utc_now()
            for plan in plans:
                if plan.disposition != "historical":
                    continue
                if plan.published is None or plan.digest is None:
                    raise PersistenceError(
                        f"legacy entry {plan.legacy_key} was not published",
                        "invalid_legacy_index",
                    )
                _upsert_historical(conn, plan, created_at)
            conn.execute("COMMIT")
        except Exception:
            rollback_quietly(conn)
            raise
    except sqlite3.OperationalError as exc:
        if is_busy_error(exc):
            raise BusyDatabaseError(str(exc)) from exc
        raise
    finally:
        conn.close()


def _upsert_historical(conn: sqlite3.Connection, plan: _LegacyPlan, created_at: str) -> None:
    published = plan.published
    if published is None or plan.digest is None:
        raise PersistenceError("historical import is missing bytes", "invalid_legacy_index")
    existing = conn.execute(
        """
        SELECT artifact_sha256
        FROM historical_imports
        WHERE legacy_key = ?
        """,
        (plan.legacy_key,),
    ).fetchone()
    if existing is not None:
        if existing["artifact_sha256"] != plan.digest:
            raise HashMismatchError(
                f"legacy entry {plan.legacy_key} is already imported with a different hash"
            )
        return
    conn.execute(
        """
        INSERT INTO artifacts (sha256, media_type, byte_size, relative_path, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(sha256) DO NOTHING
        """,
        (
            published.sha256,
            media_type_for_meta(plan.meta),
            published.byte_size,
            published.relative_path,
            created_at,
        ),
    )
    provenance = {
        "hash": plan.declared_hash,
        "path": plan.legacy_path,
        "createdAt": plan.created_at,
        "meta": plan.meta,
    }
    conn.execute(
        """
        INSERT INTO historical_imports (
            legacy_key, artifact_sha256, provenance_json, complete
        )
        VALUES (?, ?, ?, ?)
        """,
        (
            plan.legacy_key,
            plan.digest,
            canonical_json(provenance),
            1 if plan.complete else 0,
        ),
    )


def _receipt(index_present: bool, plans: list[_LegacyPlan]) -> dict[str, Any]:
    entries: list[dict[str, Any]] = []
    for plan in plans:
        entries.append(
            {
                "legacyKey": plan.legacy_key,
                "artifactSha256": plan.digest,
                "complete": plan.complete if plan.disposition == "historical" else False,
                "disposition": plan.disposition,
            }
        )
    imported = sum(1 for plan in plans if plan.disposition == "historical")
    skipped = sum(1 for plan in plans if plan.disposition == "skipped-missing")
    return {
        "schemaVersion": 1,
        "migratedAt": utc_now(),
        "sourceIndex": ".motif/cache/index.json",
        "indexPresent": index_present,
        "indexRetained": index_present,
        "imported": imported,
        "skippedMissing": skipped,
        "entries": entries,
    }


def _read_receipt(path: Path) -> dict[str, Any]:
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise PersistenceError(
            f"migration receipt is unreadable: {exc}",
            "invalid_receipt",
        ) from exc
    if not isinstance(parsed, dict):
        raise PersistenceError("migration receipt must be a JSON object", "invalid_receipt")
    return parsed


def _atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{os.getpid()}.{secrets.token_hex(4)}.tmp")
    try:
        with open(temp, "wb") as handle:
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temp, path)
        descriptor = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)
    except Exception:
        temp.unlink(missing_ok=True)
        raise
