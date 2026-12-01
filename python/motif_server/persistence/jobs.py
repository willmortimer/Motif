"""SQLite job rows. One connection per call; the caller does not keep it."""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from typing import Any

from motif_server.contracts.models import OperationReceipt, OperationRequest
from motif_server.persistence.connection import is_busy_error, open_project, rollback_quietly
from motif_server.persistence.errors import BusyDatabaseError, PersistenceError
from motif_server.persistence.jsonutil import canonical_json, utc_now
from motif_server.persistence.layout import resolve_project_root

_TERMINAL = frozenset({"succeeded", "failed", "cancelled"})
_BODY_MARKERS = ("base64", "<svg", "data:image")


class JobNotFoundError(PersistenceError):
    def __init__(self, job_id: str) -> None:
        super().__init__(f"job {job_id} was not found", "not_found")
        self.job_id = job_id


def insert_job(project_root: Any, request: OperationRequest) -> dict[str, Any]:
    root = resolve_project_root(project_root)
    job_id = f"job_{uuid.uuid4().hex}"
    now = utc_now()
    request_json = canonical_json(request.model_dump(mode="json"))
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            conn.execute(
                """
                INSERT INTO jobs (
                    id, project_id, operation, state, request_json, receipt_json,
                    diagnostics_json, error_code, error_text, cancel_requested,
                    created_at, updated_at
                ) VALUES (?, ?, ?, 'queued', ?, NULL, '[]', NULL, NULL, 0, ?, ?)
                """,
                (job_id, request.projectId, request.operation, request_json, now, now),
            )
            _insert_event(conn, job_id, "queued", "queued", now)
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
    job = get_job(root, job_id)
    if job is None:
        raise PersistenceError(f"job {job_id} was not readable after insert", "protocol")
    return job


def list_jobs(project_root: Any, *, limit: int = 200) -> list[dict[str, Any]]:
    root = resolve_project_root(project_root)
    bounded = max(1, min(int(limit), 200))
    conn = open_project(root)
    try:
        rows = conn.execute(
            """
            SELECT * FROM jobs
            ORDER BY created_at DESC, rowid DESC
            LIMIT ?
            """,
            (bounded,),
        ).fetchall()
    finally:
        conn.close()
    return [_public_job(row) for row in rows]


def get_job(project_root: Any, job_id: str) -> dict[str, Any] | None:
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    finally:
        conn.close()
    if row is None:
        return None
    return _public_job(row)


def list_job_events(project_root: Any, job_id: str, *, after_id: int = 0) -> list[dict[str, Any]]:
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        rows = conn.execute(
            """
            SELECT id, state, message, created_at
            FROM job_events
            WHERE job_id = ? AND id > ?
            ORDER BY id
            """,
            (job_id, after_id),
        ).fetchall()
    finally:
        conn.close()
    return [
        {
            "id": int(row["id"]),
            "state": str(row["state"]),
            "message": str(row["message"]),
            "createdAt": str(row["created_at"]),
        }
        for row in rows
    ]


def request_cancel(project_root: Any, job_id: str) -> dict[str, Any]:
    """Cancel a queued job immediately. A running job only sets the flag."""
    root = resolve_project_root(project_root)
    now = utc_now()
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            row = conn.execute("SELECT state FROM jobs WHERE id = ?", (job_id,)).fetchone()
            if row is None:
                conn.execute("ROLLBACK")
                raise JobNotFoundError(job_id)
            state = str(row["state"])
            if state == "queued":
                conn.execute(
                    """
                    UPDATE jobs
                    SET state = 'cancelled', cancel_requested = 1, updated_at = ?,
                        error_code = NULL, error_text = NULL
                    WHERE id = ? AND state = 'queued'
                    """,
                    (now, job_id),
                )
                _insert_event(conn, job_id, "cancelled", "cancelled", now)
            elif state == "running":
                conn.execute(
                    """
                    UPDATE jobs
                    SET cancel_requested = 1, updated_at = ?
                    WHERE id = ? AND state = 'running'
                    """,
                    (now, job_id),
                )
                _insert_event(conn, job_id, "running", "cancel requested", now)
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
    job = get_job(root, job_id)
    if job is None:
        raise JobNotFoundError(job_id)
    return job


def claim_next_job(project_root: Any) -> dict[str, Any] | None:
    """Move one queued, not-cancelled job to running and record this process pid."""
    root = resolve_project_root(project_root)
    now = utc_now()
    conn = open_project(root)
    job_id: str | None = None
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            row = conn.execute(
                """
                SELECT id FROM jobs
                WHERE state = 'queued' AND cancel_requested = 0
                ORDER BY created_at, rowid
                LIMIT 1
                """
            ).fetchone()
            if row is None:
                conn.execute("COMMIT")
                return None
            job_id = str(row["id"])
            updated = conn.execute(
                """
                UPDATE jobs
                SET state = 'running', updated_at = ?, owner_pid = ?
                WHERE id = ? AND state = 'queued' AND cancel_requested = 0
                """,
                (now, os.getpid(), job_id),
            )
            if updated.rowcount != 1:
                conn.execute("ROLLBACK")
                return None
            _insert_event(conn, job_id, "running", "started", now)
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
    if job_id is None:
        return None
    return _load_claimed(root, job_id)


def cancel_requested(project_root: Any, job_id: str) -> bool:
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        row = conn.execute(
            "SELECT cancel_requested, state FROM jobs WHERE id = ?",
            (job_id,),
        ).fetchone()
    finally:
        conn.close()
    if row is None:
        return False
    return int(row["cancel_requested"]) == 1 or str(row["state"]) == "cancelled"


def finish_job(
    project_root: Any,
    job_id: str,
    *,
    state: str,
    diagnostics: list[str],
    error_code: str | None = None,
    error_text: str | None = None,
    receipt: OperationReceipt | dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Record a terminal state. Only a running job changes."""
    if state not in _TERMINAL or state == "queued":
        raise PersistenceError(f"cannot finish a job as {state}", "protocol")
    root = resolve_project_root(project_root)
    now = utc_now()
    safe_diagnostics = [_safe_text(item) for item in diagnostics]
    safe_error = None if error_text is None else _safe_text(error_text)
    receipt_json = None
    if receipt is not None:
        if isinstance(receipt, OperationReceipt):
            payload = receipt.model_dump(mode="json")
        else:
            payload = OperationReceipt.model_validate(receipt).model_dump(mode="json")
        _reject_bulky_refs(payload)
        raw_diagnostics = payload.get("diagnostics")
        if isinstance(raw_diagnostics, list):
            payload["diagnostics"] = [
                _safe_text(item) if isinstance(item, str) else "omitted unsafe diagnostic"
                for item in raw_diagnostics
            ]
        receipt_json = canonical_json(payload)
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            # A cancel flag wins over success. Failed and cancelled still finish.
            assignment = (
                state,
                now,
                canonical_json(safe_diagnostics),
                error_code,
                safe_error,
                receipt_json,
                job_id,
            )
            if state == "succeeded":
                updated = conn.execute(
                    """
                    UPDATE jobs
                    SET state = ?, updated_at = ?, diagnostics_json = ?, error_code = ?,
                        error_text = ?, receipt_json = ?
                    WHERE id = ? AND state = 'running' AND cancel_requested = 0
                    """,
                    assignment,
                )
            else:
                updated = conn.execute(
                    """
                    UPDATE jobs
                    SET state = ?, updated_at = ?, diagnostics_json = ?, error_code = ?,
                        error_text = ?, receipt_json = ?
                    WHERE id = ? AND state = 'running'
                    """,
                    assignment,
                )
            if updated.rowcount == 1:
                message = safe_error or state
                _insert_event(conn, job_id, state, message, now)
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
    return get_job(root, job_id)


def recover_interrupted_jobs(project_root: Any, *, shutdown_pid: int | None = None) -> None:
    """Fail or cancel running jobs whose owner process is gone.

    A running row is left unchanged when ``owner_pid`` is still alive, so a
    second service does not take jobs from the first. ``shutdown_pid`` is this
    process releasing its own rows on the way out; those rows are closed even
    though the pid is still alive. Queued jobs stay queued. A missing or dead
    owner is failed, or cancelled when cancel was already requested.
    """
    root = resolve_project_root(project_root)
    now = utc_now()
    message = "service stopped before the job finished"
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            rows = conn.execute(
                "SELECT id, cancel_requested, owner_pid FROM jobs WHERE state = 'running'"
            ).fetchall()
            for row in rows:
                owner = _owner_pid(row["owner_pid"])
                if owner is not None and _pid_alive(owner) and owner != shutdown_pid:
                    continue
                job_id = str(row["id"])
                if int(row["cancel_requested"]) == 1:
                    conn.execute(
                        """
                        UPDATE jobs
                        SET state = 'cancelled', updated_at = ?, error_code = NULL,
                            error_text = NULL
                        WHERE id = ? AND state = 'running'
                        """,
                        (now, job_id),
                    )
                    _insert_event(conn, job_id, "cancelled", "cancelled", now)
                    continue
                conn.execute(
                    """
                    UPDATE jobs
                    SET state = 'failed', updated_at = ?, error_code = 'interrupted',
                        error_text = ?
                    WHERE id = ? AND state = 'running'
                    """,
                    (now, message, job_id),
                )
                _insert_event(conn, job_id, "failed", message, now)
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


def _owner_pid(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def _pid_alive(pid: int) -> bool:
    """True when ``pid`` is a live process. ``os.kill(pid, 0)`` does not signal it."""
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        # The process exists, but this user cannot signal it.
        return True
    except OSError:
        return False
    return True


def _load_claimed(project_root: Any, job_id: str) -> dict[str, Any] | None:
    conn = open_project(project_root)
    try:
        row = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
    finally:
        conn.close()
    if row is None or str(row["state"]) != "running":
        return None
    request = json.loads(str(row["request_json"]))
    if not isinstance(request, dict):
        raise PersistenceError("stored job request is not an object", "protocol")
    return {"id": job_id, "operation": str(row["operation"]), "request": request}


def _public_job(row: sqlite3.Row) -> dict[str, Any]:
    diagnostics = _load_string_list(row["diagnostics_json"])
    receipt = _public_receipt(row["receipt_json"])
    return {
        "schemaVersion": 1,
        "id": str(row["id"]),
        "operation": str(row["operation"]),
        "state": str(row["state"]),
        "diagnostics": diagnostics,
        "errorCode": None if row["error_code"] is None else str(row["error_code"]),
        "errorText": None if row["error_text"] is None else str(row["error_text"]),
        "receipt": receipt,
    }


def _public_receipt(raw: object) -> dict[str, Any] | None:
    if raw is None or raw == "":
        return None
    try:
        parsed = json.loads(str(raw))
    except json.JSONDecodeError:
        return None
    if not isinstance(parsed, dict):
        return None
    return {
        "schemaVersion": 1,
        "operation": parsed.get("operation"),
        "requestHash": parsed.get("requestHash"),
        "cache": parsed.get("cache"),
        "inputs": [_public_artifact(item) for item in _as_list(parsed.get("inputs"))],
        "outputs": [_public_artifact(item) for item in _as_list(parsed.get("outputs"))],
        "implementation": parsed.get("implementation"),
        "timingsMs": parsed.get("timingsMs") if isinstance(parsed.get("timingsMs"), dict) else {},
        "diagnostics": [
            item for item in _as_list(parsed.get("diagnostics")) if isinstance(item, str)
        ],
    }


def _public_artifact(item: object) -> dict[str, Any]:
    if not isinstance(item, dict):
        return {"schemaVersion": 1, "id": "", "sha256": "", "mediaType": "", "bytes": 0}
    return {
        "schemaVersion": 1,
        "id": item.get("id"),
        "sha256": item.get("sha256"),
        "mediaType": item.get("mediaType"),
        "bytes": item.get("bytes"),
    }


def _insert_event(
    conn: sqlite3.Connection,
    job_id: str,
    state: str,
    message: str,
    created_at: str,
) -> None:
    conn.execute(
        """
        INSERT INTO job_events (job_id, state, message, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (job_id, state, _safe_text(message), created_at),
    )


def _load_string_list(raw: object) -> list[str]:
    try:
        parsed = json.loads(str(raw) if raw is not None else "[]")
    except json.JSONDecodeError:
        return []
    if not isinstance(parsed, list):
        return []
    return [item for item in parsed if isinstance(item, str)]


def _as_list(value: object) -> list[object]:
    if isinstance(value, list):
        return value
    return []


def _safe_text(value: str) -> str:
    text = value.strip()
    lowered = text.lower()
    if any(marker in lowered for marker in _BODY_MARKERS):
        return "omitted unsafe diagnostic"
    if len(text) > 2000:
        return text[:2000]
    return text


def _reject_bulky_refs(payload: dict[str, Any]) -> None:
    for key in ("inputs", "outputs"):
        refs = payload.get(key)
        if not isinstance(refs, list):
            continue
        for ref in refs:
            if not isinstance(ref, dict):
                continue
            artifact_id = ref.get("id")
            if not isinstance(artifact_id, str) or len(artifact_id) > 200:
                raise PersistenceError("artifact id must be a short string", "protocol")
            if any(marker in artifact_id.lower() for marker in _BODY_MARKERS):
                raise PersistenceError("artifact id contains inline content", "protocol")
