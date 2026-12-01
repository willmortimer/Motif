"""SQLite evaluation records. One connection per call via open_project."""

from __future__ import annotations

import json
import sqlite3
from typing import Any

from motif_server.contracts.models import EvaluationRecord
from motif_server.persistence.connection import is_busy_error, open_project, rollback_quietly
from motif_server.persistence.errors import BusyDatabaseError, PersistenceError
from motif_server.persistence.jsonutil import canonical_json, utc_now
from motif_server.persistence.layout import resolve_project_root


class EvaluationNotFoundError(PersistenceError):
    def __init__(self, evaluation_id: str) -> None:
        super().__init__(f"evaluation {evaluation_id} was not found", "not_found")
        self.evaluation_id = evaluation_id


def put_evaluation(project_root: Any, record: EvaluationRecord) -> dict[str, Any]:
    """Insert or replace a validated EvaluationRecord. Critique is not invoked."""
    root = resolve_project_root(project_root)
    now = utc_now()
    payload = record.model_dump(mode="json", exclude_none=True)
    record_json = canonical_json(payload)
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            existing = conn.execute(
                "SELECT created_at FROM evaluations WHERE id = ?",
                (record.id,),
            ).fetchone()
            created_at = str(existing["created_at"]) if existing is not None else now
            conn.execute(
                """
                INSERT INTO evaluations (
                    id, subject_id, area, gate, summary, record_json,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    subject_id = excluded.subject_id,
                    area = excluded.area,
                    gate = excluded.gate,
                    summary = excluded.summary,
                    record_json = excluded.record_json,
                    updated_at = excluded.updated_at
                """,
                (
                    record.id,
                    record.subjectId,
                    record.area,
                    1 if record.gate else 0,
                    record.summary,
                    record_json,
                    created_at,
                    now,
                ),
            )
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
    found = get_evaluation(root, record.id)
    if found is None:
        raise PersistenceError(
            f"evaluation {record.id} was not readable after write",
            "protocol",
        )
    return found


def list_evaluations_by_subject(
    project_root: Any, subject_id: str
) -> list[dict[str, Any]]:
    """Return stored evaluation records for a subject, oldest first."""
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        rows = conn.execute(
            """
            SELECT record_json
            FROM evaluations
            WHERE subject_id = ?
            ORDER BY created_at ASC, id ASC
            """,
            (subject_id,),
        ).fetchall()
    finally:
        conn.close()
    records: list[dict[str, Any]] = []
    for row in rows:
        try:
            payload = json.loads(str(row["record_json"]))
        except json.JSONDecodeError as exc:
            raise PersistenceError(
                "evaluation record is corrupt",
                "protocol",
            ) from exc
        if not isinstance(payload, dict):
            raise PersistenceError(
                "evaluation record is not an object",
                "protocol",
            )
        records.append(EvaluationRecord.model_validate(payload).model_dump(mode="json"))
    return records


def get_evaluation(project_root: Any, evaluation_id: str) -> dict[str, Any] | None:
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        row = conn.execute(
            "SELECT record_json FROM evaluations WHERE id = ?",
            (evaluation_id,),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return None
    try:
        payload = json.loads(str(row["record_json"]))
    except json.JSONDecodeError as exc:
        raise PersistenceError(
            f"evaluation {evaluation_id} record is corrupt",
            "protocol",
        ) from exc
    if not isinstance(payload, dict):
        raise PersistenceError(
            f"evaluation {evaluation_id} record is not an object",
            "protocol",
        )
    return EvaluationRecord.model_validate(payload).model_dump(mode="json")
