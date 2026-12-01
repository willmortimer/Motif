"""Bounded in-process job runner. Not Celery and not Redis."""

from __future__ import annotations

import asyncio
import json
import os
import time
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from motif_server.contracts.canonical import canonical_json, sha256_hex
from motif_server.contracts.models import OperationReceipt
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jobs import (
    cancel_requested,
    claim_next_job,
    finish_job,
    recover_interrupted_jobs,
)
from motif_server.reconstruction.errors import ReconstructionError
from motif_server.reconstruction.study import run_study_generate
from motif_server.references.errors import ReferenceError
from motif_server.references.segment import run_reference_segment
from motif_server.references.trace import run_reference_trace

_DEFAULT_WORKERS = 2
_MAX_WORKERS = 4
_POLL_SECONDS = 0.05
_CANCEL_POLL_SECONDS = 0.2
_WORKER_TIMEOUT_SECONDS = 120.0


class JobRunner:
    def __init__(self, project_root: Path, *, workers: int = _DEFAULT_WORKERS) -> None:
        self._project_root = project_root
        self._workers = _bounded_workers(workers)
        self._stop = asyncio.Event()
        self._tasks: list[asyncio.Task[None]] = []
        self._procs: set[asyncio.subprocess.Process] = set()

    async def start(self) -> None:
        await asyncio.to_thread(recover_interrupted_jobs, self._project_root)
        for _ in range(self._workers):
            self._tasks.append(asyncio.create_task(self._loop()))

    async def stop(self) -> None:
        self._stop.set()
        for proc in list(self._procs):
            if proc.returncode is None:
                proc.kill()
        for task in self._tasks:
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()
        await asyncio.to_thread(recover_interrupted_jobs, self._project_root)

    async def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                job = await asyncio.to_thread(claim_next_job, self._project_root)
            except asyncio.CancelledError:
                raise
            except Exception:
                await self._sleep(_POLL_SECONDS)
                continue
            if job is None:
                await self._sleep(_POLL_SECONDS)
                continue
            try:
                await self._execute(job)
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                await self._fail(str(job["id"]), "internal", str(exc))

    async def _execute(self, job: dict[str, Any]) -> None:
        job_id = str(job["id"])
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        operation = str(job["operation"])
        if operation == "design.render":
            await self._run_node(job_id, job["request"])
            return
        if operation == "reference.segment":
            await self._run_reference_segment(job_id, job["request"])
            return
        if operation == "reference.trace":
            await self._run_reference_trace(job_id, job["request"])
            return
        if operation == "study.generate":
            await self._run_study_generate(job_id, job["request"])
            return
        # identity export stays failed-closed.
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        await self._fail(job_id, "not_implemented", f"{operation} is not implemented")

    async def _run_reference_segment(self, job_id: str, request: dict[str, Any]) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        try:
            result = await asyncio.to_thread(
                run_reference_segment,
                self._project_root,
                request,
            )
        except ReferenceError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except Exception as exc:
            await self._fail(job_id, "segment_failed", str(exc))
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        digest = sha256_hex(canonical_json(request))
        receipt = result.receipt.model_copy(update={"requestHash": digest})
        try:
            await asyncio.to_thread(
                finish_job,
                self._project_root,
                job_id,
                state="succeeded",
                diagnostics=list(receipt.diagnostics),
                receipt=receipt,
            )
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)

    async def _run_reference_trace(self, job_id: str, request: dict[str, Any]) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        try:
            result = await asyncio.to_thread(
                run_reference_trace,
                self._project_root,
                request,
            )
        except ReferenceError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except Exception as exc:
            await self._fail(job_id, "trace_failed", str(exc))
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        digest = sha256_hex(canonical_json(request))
        receipt = result.receipt.model_copy(update={"requestHash": digest})
        try:
            await asyncio.to_thread(
                finish_job,
                self._project_root,
                job_id,
                state="succeeded",
                diagnostics=list(receipt.diagnostics),
                receipt=receipt,
            )
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)

    async def _run_study_generate(self, job_id: str, request: dict[str, Any]) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        try:
            result = await asyncio.to_thread(
                run_study_generate,
                self._project_root,
                request,
            )
        except ReconstructionError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except ReferenceError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        except Exception as exc:
            await self._fail(job_id, "study_failed", str(exc))
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        digest = sha256_hex(canonical_json(request))
        receipt = result.receipt.model_copy(update={"requestHash": digest})
        try:
            await asyncio.to_thread(
                finish_job,
                self._project_root,
                job_id,
                state="succeeded",
                diagnostics=list(receipt.diagnostics),
                receipt=receipt,
            )
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)

    async def _run_node(self, job_id: str, request: dict[str, Any]) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        script = _worker_script()
        if not script.is_file():
            await self._fail(
                job_id,
                "worker_start",
                f"Node worker is not available at {script}",
            )
            return
        node = os.environ.get("MOTIF_NODE", "node")
        env = os.environ.copy()
        env["NODE_NO_WARNINGS"] = "1"
        try:
            proc = await asyncio.create_subprocess_exec(
                node,
                str(script),
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=str(_repo_root()),
                env=env,
            )
        except OSError as exc:
            await self._fail(job_id, "worker_start", f"Node worker failed to start: {exc}")
            return

        if proc.stdin is None or proc.stdout is None or proc.stderr is None:
            await self._fail(job_id, "worker_start", "Node worker pipes were not created")
            return
        self._procs.add(proc)
        killed = False
        timed_out = False
        stdout = b""
        stderr = b""
        stdout_task = asyncio.create_task(_read_stream(proc.stdout))
        stderr_task = asyncio.create_task(_read_stream(proc.stderr))
        try:
            payload = json.dumps(request).encode("utf-8")
            proc.stdin.write(payload)
            await proc.stdin.drain()
            proc.stdin.close()
            await proc.stdin.wait_closed()
            deadline = time.monotonic() + _WORKER_TIMEOUT_SECONDS
            while proc.returncode is None:
                try:
                    await asyncio.wait_for(proc.wait(), timeout=_CANCEL_POLL_SECONDS)
                except TimeoutError:
                    if time.monotonic() >= deadline:
                        timed_out = True
                        proc.kill()
                        await proc.wait()
                        break
                    if await self._is_cancelled(job_id):
                        killed = True
                        proc.terminate()
                        try:
                            await asyncio.wait_for(proc.wait(), timeout=2)
                        except TimeoutError:
                            proc.kill()
                            await proc.wait()
                        break
            stdout = await stdout_task
            stderr = await stderr_task
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
            if not stdout_task.done():
                stdout_task.cancel()
            if not stderr_task.done():
                stderr_task.cancel()
            self._procs.discard(proc)

        if timed_out:
            await self._fail(job_id, "worker_start", "Node worker timed out")
            return
        if proc.returncode == 0:
            await self._accept_receipt(job_id, request, stdout)
            return
        if killed:
            await self._cancel(job_id)
            return
        message = _worker_error_message(stdout, stderr)
        code = _worker_error_code(stdout)
        await self._fail(job_id, code, message)

    async def _accept_receipt(self, job_id: str, request: dict[str, Any], stdout: bytes) -> None:
        try:
            parsed = json.loads(stdout.decode("utf-8"))
            receipt = OperationReceipt.model_validate(parsed)
        except (UnicodeDecodeError, json.JSONDecodeError, ValidationError) as exc:
            await self._fail(
                job_id,
                "render_failed",
                f"Node worker returned an invalid receipt: {exc}",
            )
            return
        digest = sha256_hex(canonical_json(request))
        receipt = receipt.model_copy(update={"requestHash": digest})
        try:
            await asyncio.to_thread(
                finish_job,
                self._project_root,
                job_id,
                state="succeeded",
                diagnostics=list(receipt.diagnostics),
                receipt=receipt,
            )
        except PersistenceError as exc:
            await self._fail(job_id, exc.code, exc.message)

    async def _fail(self, job_id: str, code: str, error: str) -> None:
        await asyncio.to_thread(
            finish_job,
            self._project_root,
            job_id,
            state="failed",
            diagnostics=[error],
            error_code=code,
            error_text=error,
        )

    async def _cancel(self, job_id: str) -> None:
        await asyncio.to_thread(
            finish_job,
            self._project_root,
            job_id,
            state="cancelled",
            diagnostics=["cancelled"],
        )

    async def _is_cancelled(self, job_id: str) -> bool:
        return await asyncio.to_thread(cancel_requested, self._project_root, job_id)

    async def _sleep(self, seconds: float) -> None:
        try:
            await asyncio.wait_for(self._stop.wait(), timeout=seconds)
        except TimeoutError:
            return


def _bounded_workers(workers: int) -> int:
    if workers < 0:
        raise PersistenceError("worker count cannot be negative", "invalid_request")
    if workers > _MAX_WORKERS:
        return _MAX_WORKERS
    return workers


def _repo_root() -> Path:
    # python/motif_server/api/runner.py -> repository root
    return Path(__file__).resolve().parents[3]


def _worker_script() -> Path:
    override = os.environ.get("MOTIF_NODE_WORKER")
    if override:
        return Path(override)
    return _repo_root() / "packages" / "service" / "bin" / "worker.mjs"


async def _read_stream(stream: asyncio.StreamReader) -> bytes:
    chunks: list[bytes] = []
    while True:
        block = await stream.read(65536)
        if not block:
            return b"".join(chunks)
        chunks.append(block)


def _worker_error_message(stdout: bytes, stderr: bytes) -> str:
    parsed = _stdout_object(stdout)
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), str):
        return parsed["error"]
    text = stderr.decode("utf-8", errors="replace").strip()
    if text:
        return text
    return "Node worker failed"


def _worker_error_code(stdout: bytes) -> str:
    parsed = _stdout_object(stdout)
    if isinstance(parsed, dict) and isinstance(parsed.get("code"), str):
        return parsed["code"]
    return "render_failed"


def _stdout_object(stdout: bytes) -> object:
    try:
        return json.loads(stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
