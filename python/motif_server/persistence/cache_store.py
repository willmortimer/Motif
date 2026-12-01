"""Cache rows stored after the artifact file is durable."""

from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any, TypeVar

from motif_server.persistence.artifacts import PublishedObject, publish_object, read_object_bytes
from motif_server.persistence.connection import (
    BUSY_TIMEOUT_MS,
    is_busy_error,
    open_project,
    rollback_quietly,
)
from motif_server.persistence.errors import (
    BusyDatabaseError,
    HashMismatchError,
    PersistenceError,
)
from motif_server.persistence.jsonutil import canonical_json, is_sha256_hex, sha256_hex, utc_now
from motif_server.persistence.layout import (
    database_path,
    object_relative_path,
    resolve_project_root,
)

_FAST_BUSY_ATTEMPTS = 6
_Result = TypeVar("_Result")

_FORMAT_MEDIA_TYPES = {
    "svg": "image/svg+xml",
    "png": "image/png",
    "webp": "image/webp",
    "jpeg": "image/jpeg",
    "jpg": "image/jpeg",
    "avif": "image/avif",
}


def media_type_for_meta(meta: dict[str, Any], default: str = "application/octet-stream") -> str:
    format_name = meta.get("format")
    if isinstance(format_name, str):
        return _FORMAT_MEDIA_TYPES.get(format_name, default)
    return default


def put_cache_entry(
    project_root: Path | str,
    *,
    key: str,
    data: bytes,
    media_type: str,
    meta: dict[str, Any] | None = None,
    schema_version: int = 1,
    uncacheable: bool = False,
    expected_sha256: str | None = None,
) -> dict[str, Any]:
    """Publish ``data`` and record ``key``.

    Same-key publication is idempotent when the artifact hash matches. A
    different hash for an existing key raises ``HashMismatchError`` and does
    not replace the row. Uncacheable entries are not stored.
    """
    root = resolve_project_root(project_root)
    cache_key = _validate_key(key)
    stored_meta = _validate_meta({} if meta is None else meta)
    stored_media_type = _validate_media_type(media_type)
    stored_schema = _validate_schema_version(schema_version)
    if uncacheable or _meta_uncacheable(stored_meta):
        return {"stored": False, "uncacheable": True}

    if not isinstance(data, bytes):
        raise PersistenceError("artifact bytes are required", "invalid_request")
    digest = sha256_hex(data)
    if expected_sha256 is not None and expected_sha256 != digest:
        if not is_sha256_hex(expected_sha256):
            raise HashMismatchError("expected sha256 must be 64 lowercase hex characters")
        raise HashMismatchError(
            f"payload sha256 {digest} does not match expected {expected_sha256}"
        )

    return _retry_busy(
        lambda: _put_cache_entry_once(
            root,
            cache_key,
            data,
            digest,
            stored_media_type,
            stored_meta,
            stored_schema,
        )
    )


def _put_cache_entry_once(
    root: Path,
    cache_key: str,
    data: bytes,
    digest: str,
    media_type: str,
    meta: dict[str, Any],
    schema_version: int,
) -> dict[str, Any]:
    existing = _peek_cache_row(root, cache_key)
    if existing is not None and str(existing["artifact_sha256"]) != digest:
        raise HashMismatchError("cache key already published with a different artifact hash")

    # Hash, temp write, re-hash, fsync, then rename. A retry publishes again
    # only after that order; an existing matching object is reused.
    published = publish_object(root, data, expected_sha256=digest)
    try:
        return _commit_cache_row(
            root,
            cache_key,
            published,
            media_type,
            meta,
            schema_version,
        )
    except sqlite3.IntegrityError:
        return _reconcile_cache_conflict(
            root,
            cache_key,
            published,
            media_type,
            meta,
            schema_version,
        )


def _retry_busy(operation: Callable[[], _Result]) -> _Result:
    """Retry a fast SQLITE_BUSY. A lock held for the busy timeout still raises.

    ``test_busy_database_returns_busy_error`` holds an exclusive lock for the
    whole call and expects one busy-timeout wait. Concurrent distinct keys
    hit a short lock and both commits must succeed, so only the short errors
    are retried. Publication order stays inside ``publish_object``.
    """
    threshold = (BUSY_TIMEOUT_MS / 1000) * 0.8
    error: BusyDatabaseError | None = None
    for attempt in range(_FAST_BUSY_ATTEMPTS):
        started = time.monotonic()
        try:
            return operation()
        except BusyDatabaseError as exc:
            error = exc
            elapsed = time.monotonic() - started
            if elapsed >= threshold or attempt + 1 == _FAST_BUSY_ATTEMPTS:
                raise
            time.sleep(min(0.05 * (attempt + 1), 0.25))
    if error is None:
        raise BusyDatabaseError("database is busy")
    raise error


def get_cache_entry(project_root: Path | str, key: str) -> dict[str, Any] | None:
    """Return a published cache hit, or None when the key or file is absent."""
    root = resolve_project_root(project_root)
    cache_key = _validate_key(key)
    db_path = database_path(root)
    if not db_path.is_file():
        return None
    conn = open_project(root)
    try:
        row = _select_cache_row(conn, cache_key)
        if row is None or str(row["status"]) != "published":
            return None
        digest = str(row["artifact_sha256"])
        if str(row["relative_path"]) != object_relative_path(digest):
            raise HashMismatchError("artifact path does not match its sha256")
        data = read_object_bytes(root, digest)
        if data is None:
            return None
        return {
            "key": cache_key,
            "hash": digest,
            "relativePath": object_relative_path(digest),
            "data": data,
            "createdAt": str(row["created_at"]),
            "meta": _parse_payload(str(row["payload_json"])),
            "schemaVersion": int(row["schema_version"]),
            "status": str(row["status"]),
        }
    except sqlite3.OperationalError as exc:
        if is_busy_error(exc):
            raise BusyDatabaseError(str(exc)) from exc
        raise
    finally:
        conn.close()


def _commit_cache_row(
    project_root: Path,
    cache_key: str,
    published: PublishedObject,
    media_type: str,
    meta: dict[str, Any],
    schema_version: int,
) -> dict[str, Any]:
    conn = open_project(project_root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            _assert_file_ready(published)
            existing = _select_cache_row(conn, cache_key)
            if existing is not None:
                if str(existing["artifact_sha256"]) != published.sha256:
                    raise HashMismatchError(
                        "cache key already published with a different artifact hash"
                    )
                _ensure_artifact_row(conn, published, media_type, str(existing["created_at"]))
                conn.execute("COMMIT")
                return _stored_result(
                    published,
                    str(existing["created_at"]),
                    _parse_payload(str(existing["payload_json"])),
                    int(existing["schema_version"]),
                )
            created_at = utc_now()
            _ensure_artifact_row(conn, published, media_type, created_at)
            conn.execute(
                """
                INSERT INTO cache_entries (
                    cache_key, artifact_sha256, status, payload_json, schema_version, created_at
                )
                VALUES (?, ?, 'published', ?, ?, ?)
                """,
                (
                    cache_key,
                    published.sha256,
                    canonical_json(meta),
                    schema_version,
                    created_at,
                ),
            )
            _assert_file_ready(published)
            conn.execute("COMMIT")
            return _stored_result(published, created_at, meta, schema_version)
        except Exception:
            rollback_quietly(conn)
            raise
    except sqlite3.OperationalError as exc:
        if is_busy_error(exc):
            raise BusyDatabaseError(str(exc)) from exc
        raise
    finally:
        conn.close()


def _reconcile_cache_conflict(
    project_root: Path,
    cache_key: str,
    published: PublishedObject,
    media_type: str,
    meta: dict[str, Any],
    schema_version: int,
) -> dict[str, Any]:
    existing = _peek_cache_row(project_root, cache_key)
    if existing is None:
        return _commit_cache_row(
            project_root,
            cache_key,
            published,
            media_type,
            meta,
            schema_version,
        )
    if str(existing["artifact_sha256"]) != published.sha256:
        raise HashMismatchError("cache key already published with a different artifact hash")
    return _stored_result(
        published,
        str(existing["created_at"]),
        _parse_payload(str(existing["payload_json"])),
        int(existing["schema_version"]),
    )


def _peek_cache_row(project_root: Path, cache_key: str) -> dict[str, Any] | None:
    conn = open_project(project_root)
    try:
        row = _select_cache_row(conn, cache_key)
    except sqlite3.OperationalError as exc:
        if is_busy_error(exc):
            raise BusyDatabaseError(str(exc)) from exc
        raise
    finally:
        conn.close()
    if row is None:
        return None
    return {name: row[name] for name in row.keys()}


def _select_cache_row(conn: sqlite3.Connection, cache_key: str) -> sqlite3.Row | None:
    row = conn.execute(
        """
        SELECT
            cache_entries.cache_key,
            cache_entries.artifact_sha256,
            cache_entries.status,
            cache_entries.payload_json,
            cache_entries.schema_version,
            cache_entries.created_at,
            artifacts.relative_path
        FROM cache_entries
        JOIN artifacts ON artifacts.sha256 = cache_entries.artifact_sha256
        WHERE cache_entries.cache_key = ?
        """,
        (cache_key,),
    ).fetchone()
    return row


def _ensure_artifact_row(
    conn: sqlite3.Connection,
    published: PublishedObject,
    media_type: str,
    created_at: str,
) -> None:
    conn.execute(
        """
        INSERT INTO artifacts (sha256, media_type, byte_size, relative_path, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(sha256) DO NOTHING
        """,
        (
            published.sha256,
            media_type,
            published.byte_size,
            published.relative_path,
            created_at,
        ),
    )


def _assert_file_ready(published: PublishedObject) -> None:
    if not published.absolute_path.is_file():
        raise PersistenceError("artifact file is missing before commit", "missing_object")
    blob = published.absolute_path.read_bytes()
    actual = sha256_hex(blob)
    if actual != published.sha256 or len(blob) != published.byte_size:
        raise HashMismatchError(
            f"artifact file sha256 {actual} does not match {published.sha256}"
        )


def _stored_result(
    published: PublishedObject,
    created_at: str,
    meta: dict[str, Any],
    schema_version: int,
) -> dict[str, Any]:
    return {
        "stored": True,
        "hash": published.sha256,
        "relativePath": published.relative_path,
        "createdAt": created_at,
        "meta": meta,
        "schemaVersion": schema_version,
    }


def _parse_payload(payload_json: str) -> dict[str, Any]:
    try:
        parsed = json.loads(payload_json)
    except json.JSONDecodeError as exc:
        raise PersistenceError("cache payload is invalid JSON", "invalid_payload") from exc
    if not isinstance(parsed, dict):
        raise PersistenceError("cache payload must be a JSON object", "invalid_payload")
    return parsed


def _meta_uncacheable(meta: dict[str, Any]) -> bool:
    if meta.get("uncacheable") is True:
        return True
    dynamic = meta.get("untrackedDynamicImports")
    if dynamic is True:
        return True
    return isinstance(dynamic, list) and len(dynamic) > 0


def _validate_key(key: object) -> str:
    if not isinstance(key, str) or key == "" or len(key) > 4096 or "\x00" in key:
        raise PersistenceError("cache key is invalid", "invalid_request")
    return key


def _validate_media_type(media_type: object) -> str:
    if (
        not isinstance(media_type, str)
        or media_type.strip() == ""
        or any(char in media_type for char in "\r\n\x00")
    ):
        raise PersistenceError("mediaType is invalid", "invalid_request")
    return media_type


def _validate_schema_version(schema_version: object) -> int:
    if (
        isinstance(schema_version, bool)
        or not isinstance(schema_version, int)
        or schema_version < 1
    ):
        raise PersistenceError("schemaVersion must be a positive integer", "invalid_request")
    return schema_version


def _validate_meta(meta: object) -> dict[str, Any]:
    if not isinstance(meta, dict):
        raise PersistenceError("meta must be a JSON object", "invalid_request")
    try:
        encoded = canonical_json(meta)
        parsed = json.loads(encoded)
    except (TypeError, ValueError) as exc:
        raise PersistenceError("meta is not JSON-serializable", "invalid_request") from exc
    if not isinstance(parsed, dict):
        raise PersistenceError("meta must be a JSON object", "invalid_request")
    return parsed
