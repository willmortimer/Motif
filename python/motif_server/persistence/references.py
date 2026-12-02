"""SQLite reference registry. One connection per call via open_project.

Originals are immutable: content is content-addressed in the object store, and
registering the same bytes again returns the existing row (by sha256).
"""

from __future__ import annotations

import sqlite3
from typing import Any

from motif_server.contracts.models import (
    ReferenceImportance,
    ReferenceKind,
    ReferenceRecord,
    ReferenceRole,
)
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.connection import is_busy_error, open_project, rollback_quietly
from motif_server.persistence.errors import BusyDatabaseError, PersistenceError
from motif_server.persistence.jsonutil import utc_now
from motif_server.persistence.layout import resolve_project_root

_ALLOWED_ROLES = frozenset(
    {
        "symbol",
        "horizontal-lockup",
        "app-icon",
        "splash-screen",
        "aesthetic-inspiration",
        "context",
        "other",
    }
)
_ALLOWED_IMPORTANCE = frozenset({"primary", "supporting", "advisory"})
_ALLOWED_KINDS = frozenset({"original", "crop", "mask", "trace"})


def register_reference(
    project_root: Any,
    *,
    id: str,
    data: bytes,
    media_type: str,
    role: str,
    importance: str,
    group: str = "",
    description: str = "",
    pack_id: str | None = None,
    kind: ReferenceKind | str = "original",
) -> dict[str, Any]:
    """Publish bytes and insert an immutable reference row.

    When the payload sha256 already exists, the existing record is returned
    (including its id) without updating metadata.
    """
    ref_id = _require_nonempty(id, "id")
    media = _require_nonempty(media_type, "mediaType")
    role_value = _require_role(role)
    importance_value = _require_importance(importance)
    kind_value = _require_kind(kind)
    if not isinstance(data, bytes) or len(data) == 0:
        raise PersistenceError("reference bytes are required", "invalid_request")
    if group is None or not isinstance(group, str):
        raise PersistenceError("group must be a string", "validation")
    if description is None or not isinstance(description, str):
        raise PersistenceError("description must be a string", "validation")
    if pack_id is not None and (not isinstance(pack_id, str) or pack_id.strip() == ""):
        raise PersistenceError("packId must be a non-empty string when provided", "validation")

    root = resolve_project_root(project_root)
    published = publish_object(root, data)
    now = utc_now()
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            by_hash = conn.execute(
                "SELECT * FROM reference_records WHERE sha256 = ?",
                (published.sha256,),
            ).fetchone()
            if by_hash is not None:
                conn.execute("COMMIT")
                return _row_to_record(by_hash)

            by_id = conn.execute(
                "SELECT * FROM reference_records WHERE id = ?",
                (ref_id,),
            ).fetchone()
            if by_id is not None:
                raise PersistenceError(
                    f"reference {ref_id} already exists with different bytes",
                    "immutable",
                )

            conn.execute(
                """
                INSERT INTO reference_records (
                    id, sha256, media_type, role, importance,
                    group_name, description, pack_id, kind, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ref_id,
                    published.sha256,
                    media,
                    role_value,
                    importance_value,
                    group,
                    description,
                    pack_id,
                    kind_value,
                    now,
                ),
            )
            conn.execute("COMMIT")
        except sqlite3.IntegrityError:
            rollback_quietly(conn)
            # Concurrent insert of the same sha256: return the winner.
            existing = conn.execute(
                "SELECT * FROM reference_records WHERE sha256 = ?",
                (published.sha256,),
            ).fetchone()
            if existing is not None:
                return _row_to_record(existing)
            raise PersistenceError(
                f"reference {ref_id} could not be registered",
                "conflict",
            )
        except Exception:
            rollback_quietly(conn)
            raise
    except sqlite3.OperationalError as exc:
        if is_busy_error(exc):
            raise BusyDatabaseError(str(exc)) from exc
        raise
    finally:
        conn.close()

    found = get_reference(root, ref_id)
    if found is None:
        raise PersistenceError(
            f"reference {ref_id} was not readable after write",
            "protocol",
        )
    return found


def get_reference(project_root: Any, reference_id: str) -> dict[str, Any] | None:
    """Return one reference record, or None when missing."""
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        row = conn.execute(
            "SELECT * FROM reference_records WHERE id = ?",
            (reference_id,),
        ).fetchone()
    finally:
        conn.close()
    return None if row is None else _row_to_record(row)


def list_references(project_root: Any) -> list[dict[str, Any]]:
    """Return stored references, oldest first."""
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        rows = conn.execute(
            """
            SELECT *
            FROM reference_records
            ORDER BY created_at ASC, id ASC
            """
        ).fetchall()
    finally:
        conn.close()
    return [_row_to_record(row) for row in rows]


def _row_to_record(row: sqlite3.Row) -> dict[str, Any]:
    record = ReferenceRecord(
        schemaVersion=1,
        id=str(row["id"]),
        sha256=str(row["sha256"]),
        mediaType=str(row["media_type"]),
        role=row["role"],  # type: ignore[arg-type]
        importance=row["importance"],  # type: ignore[arg-type]
        group=str(row["group_name"]),
        description=str(row["description"]),
        packId=None if row["pack_id"] is None else str(row["pack_id"]),
        kind=row["kind"],  # type: ignore[arg-type]
    )
    return record.model_dump(mode="json")


def _require_nonempty(value: object, field: str) -> str:
    if not isinstance(value, str) or value.strip() == "":
        raise PersistenceError(f"{field} is required", "validation")
    return value.strip()


def _require_role(value: object) -> ReferenceRole:
    if not isinstance(value, str) or value not in _ALLOWED_ROLES:
        raise PersistenceError("role is invalid", "validation")
    return value  # type: ignore[return-value]


def _require_importance(value: object) -> ReferenceImportance:
    if not isinstance(value, str) or value not in _ALLOWED_IMPORTANCE:
        raise PersistenceError("importance is invalid", "validation")
    return value  # type: ignore[return-value]


def _require_kind(value: object) -> ReferenceKind:
    if not isinstance(value, str) or value not in _ALLOWED_KINDS:
        raise PersistenceError("kind is invalid", "validation")
    return value  # type: ignore[return-value]
