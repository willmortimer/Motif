from __future__ import annotations

import base64
import json
import os
import sqlite3
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

import pytest

from motif_server.contracts import canonical_json as contracts_canonical_json
from motif_server.contracts.models import OperationRequest
from motif_server.persistence.cache_store import get_cache_entry, put_cache_entry
from motif_server.persistence.connection import connect
from motif_server.persistence.errors import BusyDatabaseError, HashMismatchError
from motif_server.persistence.jobs import (
    claim_next_job,
    finish_job,
    get_job,
    insert_job,
    recover_interrupted_jobs,
    request_cancel,
)
from motif_server.persistence.jsonutil import canonical_json, sha256_hex
from motif_server.persistence.layout import database_path
from motif_server.persistence.evaluations import (
    list_evaluations_by_subject,
    put_evaluation,
)
from motif_server.persistence.legacy import migrate_legacy_cache
from motif_server.contracts.models import EvaluationRecord

PYTHON_ROOT = Path(__file__).resolve().parents[1]


def test_canonical_json_matches_contracts() -> None:
    payload = {"b": 1, "a": {"d": [1, {"z": True}], "c": "x"}}
    assert canonical_json(payload) == contracts_canonical_json(payload)
    assert sha256_hex(canonical_json(payload)) == sha256_hex(contracts_canonical_json(payload))


def test_list_evaluations_by_subject_filters(tmp_path: Path) -> None:
    put_evaluation(
        tmp_path,
        EvaluationRecord.model_validate(
            {
                "schemaVersion": 1,
                "id": "a",
                "subjectId": "revision:111",
                "area": "engineering",
                "gate": False,
                "summary": "one",
            }
        ),
    )
    put_evaluation(
        tmp_path,
        EvaluationRecord.model_validate(
            {
                "schemaVersion": 1,
                "id": "b",
                "subjectId": "revision:222",
                "area": "perceptual",
                "gate": False,
                "summary": "two",
            }
        ),
    )
    matches = list_evaluations_by_subject(tmp_path, "revision:111")
    assert [entry["id"] for entry in matches] == ["a"]


def test_schema_pragmas_and_foreign_keys(tmp_path: Path) -> None:
    put_cache_entry(
        tmp_path,
        key="seed",
        data=b"x",
        media_type="text/plain",
        meta={"format": "svg"},
    )
    conn = connect(database_path(tmp_path))
    try:
        assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
        assert str(conn.execute("PRAGMA journal_mode").fetchone()[0]).lower() == "wal"
        assert int(conn.execute("PRAGMA busy_timeout").fetchone()[0]) >= 5000
        tables = {
            str(row[0])
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            )
        }
        assert {
            "schema_migrations",
            "artifacts",
            "cache_entries",
            "historical_imports",
            "jobs",
            "job_events",
            "evaluations",
            "compare_preferences",
        } <= tables
        migrations = conn.execute(
            "SELECT version, name FROM schema_migrations ORDER BY version"
        ).fetchall()
        assert len(migrations) == 8
        assert migrations[0]["name"] == "001_initial.sql"
        assert migrations[1]["name"] == "002_jobs.sql"
        assert migrations[2]["name"] == "003_evaluations.sql"
        assert migrations[3]["name"] == "004_job_owner.sql"
        assert migrations[4]["name"] == "005_compare_preferences.sql"
        assert migrations[5]["name"] == "006_evaluation_areas.sql"
        assert migrations[6]["name"] == "007_references.sql"
        assert migrations[7]["name"] == "008_reference_semantics.sql"
        columns = {str(row["name"]) for row in conn.execute("PRAGMA table_info(jobs)")}
        assert "owner_pid" in columns
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("BEGIN IMMEDIATE")
            conn.execute(
                """
                INSERT INTO cache_entries (
                    cache_key, artifact_sha256, status, payload_json, schema_version, created_at
                ) VALUES ('missing', ?, 'published', '{}', 1, '2026-01-01T00:00:00Z')
                """,
                ("b" * 64,),
            )
    finally:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass
        conn.close()

    again = connect(database_path(tmp_path))
    try:
        count = again.execute("SELECT COUNT(*) AS n FROM schema_migrations").fetchone()
        assert count is not None
        assert int(count["n"]) == 8
    finally:
        again.close()


def test_put_get_round_trip_uses_content_addressed_objects(tmp_path: Path) -> None:
    payload = b"<svg id='cached'/>"
    stored = put_cache_entry(
        tmp_path,
        key="render-key",
        data=payload,
        media_type="image/svg+xml",
        meta={"format": "svg", "width": 10},
        schema_version=1,
    )
    digest = sha256_hex(payload)
    assert stored["stored"] is True
    assert stored["hash"] == digest
    assert stored["relativePath"] == f"objects/sha256/{digest[:2]}/{digest}"
    object_path = tmp_path / ".motif" / "objects" / "sha256" / digest[:2] / digest
    assert object_path.read_bytes() == payload
    assert list(object_path.parent.glob(".*.tmp")) == []
    assert not (tmp_path / ".motif" / "cache" / "index.json").exists()

    hit = get_cache_entry(tmp_path, "render-key")
    assert hit is not None
    assert hit["data"] == payload
    assert hit["hash"] == digest
    assert hit["meta"] == {"format": "svg", "width": 10}
    assert get_cache_entry(tmp_path, "missing") is None


def test_same_key_is_idempotent_only_when_the_hash_matches(tmp_path: Path) -> None:
    first = put_cache_entry(
        tmp_path,
        key="same",
        data=b"abc",
        media_type="text/plain",
        meta={"format": "svg"},
    )
    second = put_cache_entry(
        tmp_path,
        key="same",
        data=b"abc",
        media_type="text/plain",
        meta={"format": "svg", "ignored": True},
    )
    assert second["hash"] == first["hash"]
    assert second["meta"] == {"format": "svg"}

    with pytest.raises(HashMismatchError):
        put_cache_entry(
            tmp_path,
            key="same",
            data=b"xyz",
            media_type="text/plain",
            meta={},
        )
    hit = get_cache_entry(tmp_path, "same")
    assert hit is not None
    assert hit["data"] == b"abc"


def test_expected_hash_mismatch_does_not_publish(tmp_path: Path) -> None:
    payload = b"abc"
    digest = sha256_hex(payload)
    with pytest.raises(HashMismatchError):
        put_cache_entry(
            tmp_path,
            key="mismatch",
            data=payload,
            media_type="text/plain",
            meta={},
            expected_sha256="ab" * 32,
        )
    assert not (tmp_path / ".motif" / "motif.sqlite").exists()
    final = tmp_path / ".motif" / "objects" / "sha256" / digest[:2] / digest
    assert not final.exists()


def test_missing_file_is_not_a_hit_and_republish_repairs_it(tmp_path: Path) -> None:
    payload = b"repair-me"
    put_cache_entry(
        tmp_path,
        key="repair",
        data=payload,
        media_type="text/plain",
        meta={"n": 1},
    )
    digest = sha256_hex(payload)
    object_path = tmp_path / ".motif" / "objects" / "sha256" / digest[:2] / digest
    object_path.unlink()
    assert get_cache_entry(tmp_path, "repair") is None

    put_cache_entry(
        tmp_path,
        key="repair",
        data=payload,
        media_type="text/plain",
        meta={"n": 1},
    )
    assert object_path.read_bytes() == payload
    hit = get_cache_entry(tmp_path, "repair")
    assert hit is not None
    assert hit["data"] == payload


def test_corrupt_object_file_is_not_swallowed(tmp_path: Path) -> None:
    put_cache_entry(
        tmp_path,
        key="corrupt",
        data=b"original",
        media_type="text/plain",
        meta={},
    )
    digest = sha256_hex(b"original")
    object_path = tmp_path / ".motif" / "objects" / "sha256" / digest[:2] / digest
    object_path.write_bytes(b"tampered")
    with pytest.raises(HashMismatchError):
        get_cache_entry(tmp_path, "corrupt")


def test_uncacheable_put_stores_nothing(tmp_path: Path) -> None:
    result = put_cache_entry(
        tmp_path,
        key="dynamic",
        data=b"nope",
        media_type="text/plain",
        meta={"untrackedDynamicImports": ["./dynamic.ts"]},
    )
    assert result == {"stored": False, "uncacheable": True}
    assert not (tmp_path / ".motif" / "motif.sqlite").exists()
    assert get_cache_entry(tmp_path, "dynamic") is None


def test_legacy_import_is_historical_and_keeps_the_index(tmp_path: Path) -> None:
    payload = b"<svg/>"
    digest = sha256_hex(payload)
    cache_dir = tmp_path / ".motif" / "cache"
    legacy_object = cache_dir / "objects" / digest[:2] / digest
    legacy_object.parent.mkdir(parents=True)
    legacy_object.write_bytes(payload)
    missing_key = "missing-object"
    index = {
        "version": 1,
        "entries": {
            "legacy-key": {
                "hash": digest,
                "path": f"objects/{digest[:2]}/{digest}",
                "createdAt": "2026-01-01T00:00:00.000Z",
                "meta": {"format": "svg"},
            },
            missing_key: {
                "hash": "c" * 64,
                "path": "objects/cc/" + ("c" * 64),
                "createdAt": "2026-01-01T00:00:00.000Z",
                "meta": {"format": "png"},
            },
        },
    }
    index_path = cache_dir / "index.json"
    index_path.write_text(json.dumps(index), encoding="utf-8")

    receipt = migrate_legacy_cache(tmp_path)
    assert receipt["imported"] == 1
    assert receipt["skippedMissing"] == 1
    assert receipt["indexRetained"] is True
    assert index_path.is_file()
    assert index_path.read_text(encoding="utf-8") == json.dumps(index)
    new_object = tmp_path / ".motif" / "objects" / "sha256" / digest[:2] / digest
    assert new_object.read_bytes() == payload
    assert get_cache_entry(tmp_path, "legacy-key") is None

    conn = connect(database_path(tmp_path))
    try:
        row = conn.execute(
            """
            SELECT artifact_sha256, complete, provenance_json
            FROM historical_imports
            WHERE legacy_key = 'legacy-key'
            """
        ).fetchone()
        assert row is not None
        assert row["artifact_sha256"] == digest
        assert int(row["complete"]) == 0
        missing = conn.execute(
            "SELECT legacy_key FROM historical_imports WHERE legacy_key = ?",
            (missing_key,),
        ).fetchone()
        assert missing is None
    finally:
        conn.close()

    receipt_path = cache_dir / "migration-receipt.json"
    first_bytes = receipt_path.read_bytes()
    assert migrate_legacy_cache(tmp_path)["imported"] == 1
    assert receipt_path.read_bytes() == first_bytes


def test_complete_legacy_provenance_is_still_historical(tmp_path: Path) -> None:
    payload = b"complete"
    digest = sha256_hex(payload)
    cache_dir = tmp_path / ".motif" / "cache"
    legacy_object = cache_dir / "objects" / digest[:2] / digest
    legacy_object.parent.mkdir(parents=True)
    legacy_object.write_bytes(payload)
    meta = {
        "operationSchemaVersion": 1,
        "inputArtifactHashes": [],
        "transitiveSourceHashes": [],
        "arguments": {"color": "#fff"},
        "references": [],
        "fontHashes": [],
        "renderProfile": {"id": "preview"},
        "rendererVersions": {"motif-svg": "0.0.0"},
        "parameters": {},
        "environmentIdentity": "local",
    }
    index = {
        "version": 1,
        "entries": {
            "full": {
                "hash": digest,
                "path": f"objects/{digest[:2]}/{digest}",
                "createdAt": "2026-01-01T00:00:00.000Z",
                "meta": meta,
            }
        },
    }
    (cache_dir / "index.json").write_text(json.dumps(index), encoding="utf-8")
    receipt = migrate_legacy_cache(tmp_path)
    assert receipt["entries"][0]["complete"] is True
    assert get_cache_entry(tmp_path, "full") is None
    conn = connect(database_path(tmp_path))
    try:
        row = conn.execute(
            "SELECT complete FROM historical_imports WHERE legacy_key = 'full'"
        ).fetchone()
        assert row is not None
        assert int(row["complete"]) == 1
    finally:
        conn.close()


def test_legacy_hash_mismatch_does_not_write_a_receipt(tmp_path: Path) -> None:
    cache_dir = tmp_path / ".motif" / "cache"
    payload = b"bytes"
    digest = sha256_hex(payload)
    legacy_object = cache_dir / "objects" / digest[:2] / digest
    legacy_object.parent.mkdir(parents=True)
    legacy_object.write_bytes(payload)
    index = {
        "version": 1,
        "entries": {
            "bad": {
                "hash": "d" * 64,
                "path": f"objects/{digest[:2]}/{digest}",
                "createdAt": "2026-01-01T00:00:00.000Z",
                "meta": {},
            }
        },
    }
    (cache_dir / "index.json").write_text(json.dumps(index), encoding="utf-8")
    with pytest.raises(HashMismatchError):
        migrate_legacy_cache(tmp_path)
    assert not (cache_dir / "migration-receipt.json").exists()
    assert (cache_dir / "index.json").is_file()


def test_legacy_path_escape_is_rejected(tmp_path: Path) -> None:
    cache_dir = tmp_path / ".motif" / "cache"
    cache_dir.mkdir(parents=True)
    index = {
        "version": 1,
        "entries": {
            "escape": {
                "hash": "e" * 64,
                "path": "../secrets",
                "createdAt": "2026-01-01T00:00:00.000Z",
                "meta": {},
            }
        },
    }
    (cache_dir / "index.json").write_text(json.dumps(index), encoding="utf-8")
    with pytest.raises(Exception, match="escapes"):
        migrate_legacy_cache(tmp_path)
    assert not (cache_dir / "migration-receipt.json").exists()


def test_recover_interrupted_jobs_keeps_live_owner(tmp_path: Path) -> None:
    running_id = _running_job(tmp_path)
    queued = insert_job(tmp_path, _operation_request("reference.trace"))
    recover_interrupted_jobs(tmp_path)
    running = get_job(tmp_path, running_id)
    assert running is not None
    assert running["state"] == "running"
    queued_job = get_job(tmp_path, queued["id"])
    assert queued_job is not None
    assert queued_job["state"] == "queued"
    conn = connect(database_path(tmp_path))
    try:
        row = conn.execute("SELECT owner_pid FROM jobs WHERE id = ?", (running_id,)).fetchone()
    finally:
        conn.close()
    assert row is not None
    assert int(row["owner_pid"]) == os.getpid()


def test_recover_interrupted_jobs_keeps_live_owner_after_cancel_request(tmp_path: Path) -> None:
    job_id = _running_job(tmp_path)
    flagged = request_cancel(tmp_path, job_id)
    assert flagged["state"] == "running"
    recover_interrupted_jobs(tmp_path)
    current = get_job(tmp_path, job_id)
    assert current is not None
    assert current["state"] == "running"


def test_recover_interrupted_jobs_fails_dead_or_missing_owner(tmp_path: Path) -> None:
    dead_job = _running_job(tmp_path)
    missing_job = _running_job(tmp_path)
    cancel_job = _running_job(tmp_path)
    dead = _dead_pid()
    conn = connect(database_path(tmp_path))
    try:
        conn.execute("UPDATE jobs SET owner_pid = ? WHERE id = ?", (dead, dead_job))
        conn.execute("UPDATE jobs SET owner_pid = NULL WHERE id = ?", (missing_job,))
        conn.execute(
            "UPDATE jobs SET owner_pid = ?, cancel_requested = 1 WHERE id = ?",
            (dead, cancel_job),
        )
    finally:
        conn.close()
    recover_interrupted_jobs(tmp_path)
    dead_row = get_job(tmp_path, dead_job)
    missing_row = get_job(tmp_path, missing_job)
    cancel_row = get_job(tmp_path, cancel_job)
    assert dead_row is not None and dead_row["state"] == "failed"
    assert dead_row["errorCode"] == "interrupted"
    assert missing_row is not None and missing_row["state"] == "failed"
    assert missing_row["errorCode"] == "interrupted"
    assert cancel_row is not None and cancel_row["state"] == "cancelled"


def test_recover_interrupted_jobs_releases_shutdown_pid(tmp_path: Path) -> None:
    job_id = _running_job(tmp_path)
    recover_interrupted_jobs(tmp_path, shutdown_pid=os.getpid())
    current = get_job(tmp_path, job_id)
    assert current is not None
    assert current["state"] == "failed"
    assert current["errorCode"] == "interrupted"


def test_finish_succeeded_does_not_override_cancel(tmp_path: Path) -> None:
    job_id = _running_job(tmp_path)
    request_cancel(tmp_path, job_id)
    finished = finish_job(
        tmp_path,
        job_id,
        state="succeeded",
        diagnostics=[],
        receipt={
            "schemaVersion": 1,
            "operation": "design.render",
            "requestHash": "ab" * 32,
            "cache": "miss",
            "inputs": [],
            "outputs": [],
            "implementation": "test",
            "timingsMs": {},
            "diagnostics": [],
        },
    )
    assert finished is not None
    assert finished["state"] == "running"
    assert finished["receipt"] is None


def test_concurrent_distinct_keys_both_commit(tmp_path: Path) -> None:
    errors: list[BaseException] = []
    barrier = threading.Barrier(2)

    def worker(index: int) -> None:
        try:
            barrier.wait(timeout=5)
            put_cache_entry(
                tmp_path,
                key=f"key-{index}",
                data=f"payload-{index}".encode(),
                media_type="text/plain",
                meta={"index": index},
            )
        except BaseException as exc:  # pragma: no cover - asserted below
            errors.append(exc)

    threads = [threading.Thread(target=worker, args=(index,)) for index in (1, 2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert errors == []
    first = get_cache_entry(tmp_path, "key-1")
    second = get_cache_entry(tmp_path, "key-2")
    assert first is not None and first["data"] == b"payload-1"
    assert second is not None and second["data"] == b"payload-2"


def test_busy_database_returns_busy_error(tmp_path: Path) -> None:
    put_cache_entry(
        tmp_path,
        key="held",
        data=b"held",
        media_type="text/plain",
        meta={},
    )
    holder = sqlite3.connect(database_path(tmp_path), timeout=0, isolation_level=None)
    holder.execute("BEGIN EXCLUSIVE")
    started = time.monotonic()
    try:
        with pytest.raises(BusyDatabaseError):
            put_cache_entry(
                tmp_path,
                key="other",
                data=b"other",
                media_type="text/plain",
                meta={},
            )
    finally:
        holder.execute("ROLLBACK")
        holder.close()
    elapsed = time.monotonic() - started
    assert elapsed >= 4.5


def test_cli_put_get_and_hash_mismatch(tmp_path: Path) -> None:
    payload = b"cli-bytes"
    digest = sha256_hex(payload)
    stored = _cli(
        "put",
        {
            "projectRoot": str(tmp_path),
            "key": "cli",
            "bytesBase64": base64.b64encode(payload).decode("ascii"),
            "mediaType": "text/plain",
            "meta": {"format": "svg"},
            "expectedSha256": digest,
        },
    )
    assert stored.returncode == 0
    body = json.loads(stored.stdout)
    assert body["ok"] is True
    assert body["hash"] == digest

    fetched = _cli("get", {"projectRoot": str(tmp_path), "key": "cli"})
    assert fetched.returncode == 0
    hit = json.loads(fetched.stdout)
    assert hit["hit"] is True
    assert base64.b64decode(hit["bytesBase64"]) == payload

    missing = _cli("get", {"projectRoot": str(tmp_path), "key": "absent"})
    assert json.loads(missing.stdout) == {"hit": False, "ok": True}

    rejected = _cli(
        "put",
        {
            "projectRoot": str(tmp_path),
            "key": "bad",
            "bytesBase64": base64.b64encode(payload).decode("ascii"),
            "expectedSha256": "ab" * 32,
        },
    )
    assert rejected.returncode == 1
    error = json.loads(rejected.stdout)
    assert error["ok"] is False
    assert error["code"] == "hash_mismatch"
    # The successful put above already published this digest. A mismatched
    # request must not publish an object under the wrong hash.
    assert (tmp_path / ".motif" / "objects" / "sha256" / digest[:2] / digest).is_file()
    assert not (tmp_path / ".motif" / "objects" / "sha256" / "ab" / ("ab" * 32)).exists()


def test_cli_usage_is_json_on_stdout() -> None:
    proc = _cli_raw([])
    assert proc.returncode == 1
    body = json.loads(proc.stdout)
    assert body["ok"] is False
    assert body["code"] == "usage"


def test_cli_migrate(tmp_path: Path) -> None:
    cache_dir = tmp_path / ".motif" / "cache"
    cache_dir.mkdir(parents=True)
    proc = _cli("migrate", {"projectRoot": str(tmp_path)})
    assert proc.returncode == 0
    body = json.loads(proc.stdout)
    assert body["ok"] is True
    assert body["receipt"]["imported"] == 0
    assert (cache_dir / "migration-receipt.json").is_file()
    assert not (cache_dir / "index.json").exists()


def _operation_request(operation: str = "design.render") -> OperationRequest:
    return OperationRequest.model_validate(
        {
            "schemaVersion": 1,
            "projectId": "proj",
            "operation": operation,
            "inputs": [],
            "parameters": {"selector": "mark/primary"},
            "profile": {
                "schemaVersion": 1,
                "id": "preview",
                "width": 32,
                "height": 32,
                "format": "svg",
                "background": None,
                "renderer": "node",
                "rendererVersion": "test",
            },
        }
    )


def _running_job(tmp_path: Path) -> str:
    job = insert_job(tmp_path, _operation_request())
    claimed = claim_next_job(tmp_path)
    assert claimed is not None
    assert claimed["id"] == job["id"]
    return str(job["id"])


def _dead_pid() -> int:
    pid = 1_000_000
    while pid < 1_002_000:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return pid
        except OSError:
            pid += 1
            continue
        pid += 1
    raise AssertionError("could not find an unused pid")


def _cli(command: str, payload: dict[str, Any]) -> subprocess.CompletedProcess[str]:
    return _cli_raw([command], payload)


def _cli_raw(
    args: list[str],
    payload: dict[str, Any] | None = None,
) -> subprocess.CompletedProcess[str]:
    env = dict(os.environ)
    env["PYTHONPATH"] = str(PYTHON_ROOT)
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return subprocess.run(
        [sys.executable, "-m", "motif_server.persistence", *args],
        input=None if payload is None else json.dumps(payload),
        text=True,
        capture_output=True,
        cwd=PYTHON_ROOT,
        check=False,
        env=env,
    )
