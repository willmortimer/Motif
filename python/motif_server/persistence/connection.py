"""SQLite connections. One connection per operation; nothing process-global."""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path

from motif_server.persistence.errors import BusyDatabaseError, PersistenceError
from motif_server.persistence.jsonutil import utc_now
from motif_server.persistence.layout import database_path

BUSY_TIMEOUT_MS = 5000
_MIGRATION_NAME = re.compile(r"^(\d+)_([A-Za-z0-9_-]+)\.sql$")
_MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"


def is_busy_error(exc: sqlite3.Error) -> bool:
    code = getattr(exc, "sqlite_errorcode", None)
    if code in {sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED}:
        return True
    message = str(exc).lower()
    return "database is locked" in message or "database is busy" in message


def connect(db_path: Path) -> sqlite3.Connection:
    """Open a connection and apply schema migrations.

    ``journal_mode`` is persistent. ``foreign_keys`` and ``busy_timeout`` are
    set on every connection. The caller closes the connection.
    """
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(
        db_path,
        timeout=BUSY_TIMEOUT_MS / 1000,
        isolation_level=None,
    )
    conn.row_factory = sqlite3.Row
    try:
        _apply_pragmas(conn)
        apply_migrations(conn)
    except sqlite3.OperationalError as exc:
        conn.close()
        if is_busy_error(exc):
            raise BusyDatabaseError(str(exc)) from exc
        raise
    except Exception:
        conn.close()
        raise
    return conn


def open_project(project_root: Path) -> sqlite3.Connection:
    return connect(database_path(project_root))


def _apply_pragmas(conn: sqlite3.Connection) -> None:
    # journal_mode can commit; enable foreign keys after it, on every connection.
    journal = conn.execute("PRAGMA journal_mode = WAL").fetchall()
    if not journal or str(journal[0][0]).lower() != "wal":
        raise PersistenceError("failed to enable WAL", "schema")
    conn.execute("PRAGMA foreign_keys = ON").fetchall()
    conn.execute(f"PRAGMA busy_timeout = {BUSY_TIMEOUT_MS}").fetchall()

    foreign_keys = conn.execute("PRAGMA foreign_keys").fetchone()
    if foreign_keys is None or int(foreign_keys[0]) != 1:
        raise PersistenceError("foreign keys are unavailable", "schema")
    timeout = conn.execute("PRAGMA busy_timeout").fetchone()
    if timeout is None or int(timeout[0]) < BUSY_TIMEOUT_MS:
        raise PersistenceError("busy timeout is below 5000 ms", "schema")


def apply_migrations(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        """
    )
    pending = [item for item in _migration_files() if item[0] not in _applied_versions(conn)]
    if not pending:
        return
    conn.execute("BEGIN IMMEDIATE")
    try:
        applied = _applied_versions(conn)
        for version, path in _migration_files():
            if version in applied:
                continue
            _execute_sql_file(conn, path)
            conn.execute(
                """
                INSERT INTO schema_migrations (version, name, applied_at)
                VALUES (?, ?, ?)
                """,
                (version, path.name, utc_now()),
            )
        conn.execute("COMMIT")
    except Exception:
        _rollback_quietly(conn)
        raise


def _applied_versions(conn: sqlite3.Connection) -> set[int]:
    rows = conn.execute("SELECT version FROM schema_migrations").fetchall()
    return {int(row["version"]) for row in rows}


def _migration_files() -> list[tuple[int, Path]]:
    if not _MIGRATIONS_DIR.is_dir():
        raise PersistenceError("migration directory is missing", "schema")
    found: list[tuple[int, Path]] = []
    for path in _MIGRATIONS_DIR.glob("*.sql"):
        match = _MIGRATION_NAME.fullmatch(path.name)
        if match is None:
            raise PersistenceError(f"invalid migration name {path.name}", "schema")
        found.append((int(match.group(1)), path))
    found.sort(key=lambda item: item[0])
    if not found:
        raise PersistenceError("no SQL migrations are packaged", "schema")
    return found


def _execute_sql_file(conn: sqlite3.Connection, path: Path) -> None:
    """Run a migration script without ``executescript`` (that commits)."""
    statement_lines: list[str] = []
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if stripped.startswith("--"):
            continue
        statement_lines.append(line)
        if stripped.endswith(";"):
            statement = "\n".join(statement_lines).strip()
            statement_lines = []
            if statement:
                conn.execute(statement)
    trailing = "\n".join(statement_lines).strip()
    if trailing:
        conn.execute(trailing)


def rollback_quietly(conn: sqlite3.Connection) -> None:
    _rollback_quietly(conn)


def _rollback_quietly(conn: sqlite3.Connection) -> None:
    try:
        conn.execute("ROLLBACK")
    except sqlite3.Error:
        return
