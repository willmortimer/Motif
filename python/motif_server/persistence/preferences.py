"""SQLite compare-preference records. One connection per call via open_project."""

from __future__ import annotations

import sqlite3
from typing import Any, Literal

from motif_server.persistence.connection import is_busy_error, open_project, rollback_quietly
from motif_server.persistence.errors import BusyDatabaseError, PersistenceError
from motif_server.persistence.jsonutil import utc_now
from motif_server.persistence.layout import resolve_project_root

CompareChoice = Literal["left", "right"]


def list_compare_preferences(project_root: Any) -> list[dict[str, Any]]:
    """Return stored compare preferences, oldest first."""
    root = resolve_project_root(project_root)
    conn = open_project(root)
    try:
        rows = conn.execute(
            """
            SELECT left_selector, right_selector, choice, created_at
            FROM compare_preferences
            ORDER BY id ASC
            """,
        ).fetchall()
    finally:
        conn.close()
    return [_row_to_record(row) for row in rows]


def append_compare_preference(
    project_root: Any,
    *,
    left: str,
    right: str,
    choice: CompareChoice,
) -> list[dict[str, Any]]:
    """Append one preference row and return the full stored list."""
    if choice not in ("left", "right"):
        raise PersistenceError("choice must be left or right", "validation")
    if not left.strip() or not right.strip():
        raise PersistenceError("left and right selectors are required", "validation")
    root = resolve_project_root(project_root)
    now = utc_now()
    conn = open_project(root)
    try:
        conn.execute("BEGIN IMMEDIATE")
        try:
            conn.execute(
                """
                INSERT INTO compare_preferences (
                    left_selector, right_selector, choice, created_at
                ) VALUES (?, ?, ?, ?)
                """,
                (left, right, choice, now),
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
    return list_compare_preferences(root)


def _row_to_record(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "left": str(row["left_selector"]),
        "right": str(row["right_selector"]),
        "choice": str(row["choice"]),
        "createdAt": str(row["created_at"]),
    }