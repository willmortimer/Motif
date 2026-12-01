"""Bounded in-process job runner. Not Celery and not Redis.

design.render stays a Node subprocess. artifact.qualify runs in-process against
stored object bytes. reference.segment, reference.trace, and study.generate run
as ``python -m motif_server.persistence.child`` so cancel can terminate the
work. Bytes are published only after that process exits 0 and the sha256 values
match. A killed or cancelled process is not succeeded.
"""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from motif_server.api.recipes import (
    export_identity,
    export_recipe,
    preview_recipe,
    qualify_identity,
)
from motif_server.api.binding import require_allowed_root
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jobs import (
    cancel_requested,
    claim_next_job,
    finish_job,
    recover_interrupted_jobs,
)
from motif_server.persistence.jsonutil import canonical_json
from motif_server.api.boards import (
    BoardRenderError,
    board_parameters_from_request,
    render_board,
)
from motif_server.persistence.staged import publish_child_result, publish_node_render
from motif_server.qualification.artifact import qualify_stored_artifact

_DEFAULT_WORKERS = 2
_MAX_WORKERS = 4
_POLL_SECONDS = 0.05
_CANCEL_POLL_SECONDS = 0.2
_WORKER_TIMEOUT_SECONDS = 120.0
_CHILD_FAILURE = {
    "reference.segment": "segment_failed",
    "reference.trace": "trace_failed",
    "study.generate": "study_failed",
}


class _StartError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


@dataclass(frozen=True)
class _ProcessResult:
    returncode: int | None
    stdout: bytes
    stderr: bytes
    killed: bool
    timed_out: bool


class JobRunner:
    def __init__(
        self,
        project_root: Path,
        *,
        workers: int = _DEFAULT_WORKERS,
        allowlist: tuple[Path, ...] | list[Path] | None = None,
    ) -> None:
        self._project_root = project_root
        self._allowlist = tuple(allowlist) if allowlist is not None else (project_root.resolve(),)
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
        # This process is leaving. Release only its rows; another live service
        # still owns the jobs whose pid is not ours.
        await asyncio.to_thread(
            recover_interrupted_jobs,
            self._project_root,
            shutdown_pid=os.getpid(),
        )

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
        foreign = self._foreign_root_error(job["request"])
        if foreign is not None:
            await self._fail(job_id, foreign.code, foreign.message)
            return
        if operation == "design.render":
            await self._run_node(job_id, job["request"])
            return
        if operation == "artifact.qualify":
            await self._run_qualify(job_id, job["request"])
            return
        if operation in ("board.render", "study.render-board"):
            await self._run_board_render(job_id, job["request"])
            return
        if operation == "recipe.preview":
            await self._run_recipe_preview(job_id, job["request"])
            return
        if operation == "recipe.export":
            await self._run_recipe_export(job_id, job["request"])
            return
        if operation == "identity.qualify":
            await self._run_identity_qualify(job_id, job["request"])
            return
        if operation == "identity.export":
            await self._run_identity_export(job_id, job["request"])
            return
        failure_code = _CHILD_FAILURE.get(operation)
        if failure_code is not None:
            await self._run_child(job_id, job["request"], failure_code)
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        await self._fail(job_id, "not_implemented", f"{operation} is not implemented")

    async def _run_board_render(self, job_id: str, request: dict[str, Any]) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        try:
            root, board_id, selector = board_parameters_from_request(
                request, self._project_root
            )
            result = await asyncio.to_thread(
                render_board,
                root,
                board_id=board_id,
                selector=selector,
            )
        except BoardRenderError as exc:
            await self._fail(job_id, exc.code, exc.message)
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        await asyncio.to_thread(
            finish_job,
            self._project_root,
            job_id,
            state="succeeded",
            diagnostics=[canonical_json(result)],
        )

    async def _run_qualify(self, job_id: str, request: dict[str, Any]) -> None:
        """Qualify stored artifact bytes in-process. Does not spawn Node."""
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        parameters = request.get("parameters")
        if not isinstance(parameters, dict):
            parameters = {}
        inputs = request.get("inputs")
        if not isinstance(inputs, list):
            inputs = []
        artifact_sha = parameters.get("artifactSha256")
        if not isinstance(artifact_sha, str) or artifact_sha.strip() == "":
            first = inputs[0] if inputs else ""
            artifact_sha = first if isinstance(first, str) else ""
        policy_id = parameters.get("policyId")
        if not isinstance(policy_id, str):
            policy_id = ""
        try:
            receipt = await asyncio.to_thread(
                qualify_stored_artifact,
                self._project_root,
                artifact_sha,
                policy_id,
                parameters,
            )
        except Exception as exc:
            await self._fail(job_id, "internal", str(exc))
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        # Qualifier ran: succeed even when the receipt itself failed closed.
        await asyncio.to_thread(
            finish_job,
            self._project_root,
            job_id,
            state="succeeded",
            diagnostics=[canonical_json(receipt)],
        )

    async def _run_recipe_preview(self, job_id: str, request: dict[str, Any]) -> None:
        await self._run_inprocess_result(
            job_id,
            request,
            lambda parameters: preview_recipe(
                _project_root_param(parameters, self._project_root),
                _require_str(parameters, "recipe"),
                _require_str(parameters, "selector"),
            ),
        )

    async def _run_recipe_export(self, job_id: str, request: dict[str, Any]) -> None:
        await self._run_inprocess_result(
            job_id,
            request,
            lambda parameters: export_recipe(
                _project_root_param(parameters, self._project_root),
                _require_str(parameters, "recipe"),
                _require_str(parameters, "selector"),
            ),
        )

    async def _run_identity_qualify(self, job_id: str, request: dict[str, Any]) -> None:
        await self._run_inprocess_result(
            job_id,
            request,
            lambda parameters: qualify_identity(
                _project_root_param(parameters, self._project_root),
                _require_str(parameters, "identityId"),
                _require_str(parameters, "policyId"),
                parameters,
            ),
        )

    async def _run_identity_export(self, job_id: str, request: dict[str, Any]) -> None:
        await self._run_inprocess_result(
            job_id,
            request,
            lambda parameters: export_identity(
                _project_root_param(parameters, self._project_root),
                _require_str(parameters, "identityId"),
                profile=_optional_str(parameters, "profile"),
            ),
        )

    async def _run_inprocess_result(
        self,
        job_id: str,
        request: dict[str, Any],
        run: Any,
    ) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        parameters = request.get("parameters")
        if not isinstance(parameters, dict):
            parameters = {}
        try:
            result = await asyncio.to_thread(run, parameters)
        except PersistenceError as exc:
            await self._fail(job_id, exc.code or "internal", exc.message)
            return
        except Exception as exc:
            await self._fail(job_id, "internal", str(exc))
            return
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        await asyncio.to_thread(
            finish_job,
            self._project_root,
            job_id,
            state="succeeded",
            diagnostics=[canonical_json(result)],
        )

    async def _run_child(self, job_id: str, request: dict[str, Any], failure_code: str) -> None:
        if await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        argv = _python_child_argv()
        if argv is None:
            await self._fail(
                job_id,
                "invalid_request",
                "MOTIF_JOB_CHILD must be a local path",
            )
            return
        try:
            outcome = await self._supervise(
                job_id,
                argv,
                json.dumps(
                    {"projectRoot": str(self._project_root), "request": request}
                ).encode("utf-8"),
                cwd=None,
                env=_child_env(),
            )
        except _StartError as exc:
            await self._fail(job_id, "worker_start", f"job child failed to start: {exc.message}")
            return
        await self._finish_process(
            job_id,
            request,
            outcome,
            failure_code=failure_code,
            kind="child",
        )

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
            outcome = await self._supervise(
                job_id,
                [node, str(script)],
                json.dumps(request).encode("utf-8"),
                cwd=str(_repo_root()),
                env=env,
            )
        except _StartError as exc:
            await self._fail(job_id, "worker_start", f"Node worker failed to start: {exc.message}")
            return
        await self._finish_process(
            job_id,
            request,
            outcome,
            failure_code="render_failed",
            kind="node",
        )

    async def _supervise(
        self,
        job_id: str,
        argv: list[str],
        payload: bytes,
        *,
        cwd: str | None,
        env: dict[str, str],
    ) -> _ProcessResult:
        try:
            proc = await asyncio.create_subprocess_exec(
                *argv,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=cwd,
                env=env,
            )
        except OSError as exc:
            raise _StartError(str(exc)) from exc

        if proc.stdin is None or proc.stdout is None or proc.stderr is None:
            if proc.returncode is None:
                proc.kill()
            raise _StartError("worker pipes were not created")
        self._procs.add(proc)
        killed = False
        timed_out = False
        stdout = b""
        stderr = b""
        stdout_task = asyncio.create_task(_read_stream(proc.stdout))
        stderr_task = asyncio.create_task(_read_stream(proc.stderr))
        try:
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
        except asyncio.CancelledError:
            raise
        except Exception:
            # A killed or timed-out child can close the pipes. Cancel still wins.
            if not killed and not timed_out:
                raise
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
            if not stdout_task.done():
                stdout_task.cancel()
            if not stderr_task.done():
                stderr_task.cancel()
            self._procs.discard(proc)
        return _ProcessResult(
            returncode=proc.returncode,
            stdout=stdout,
            stderr=stderr,
            killed=killed,
            timed_out=timed_out,
        )

    async def _finish_process(
        self,
        job_id: str,
        request: dict[str, Any],
        outcome: _ProcessResult,
        *,
        failure_code: str,
        kind: str,
    ) -> None:
        if outcome.timed_out:
            if kind == "node":
                await self._fail(job_id, "worker_start", "Node worker timed out")
            else:
                await self._fail(job_id, failure_code, "job child timed out")
            return
        if outcome.killed or await self._is_cancelled(job_id):
            await self._cancel(job_id)
            return
        if outcome.returncode == 0:
            accept = accept_node_stdout if kind == "node" else accept_child_stdout
            await asyncio.to_thread(
                accept,
                self._project_root,
                job_id,
                request,
                outcome.stdout,
                failure_code,
            )
            return
        fallback = "Node worker failed" if kind == "node" else "job child failed"
        await self._fail(
            job_id,
            _worker_error_code(outcome.stdout, failure_code),
            _worker_error_message(outcome.stdout, outcome.stderr, fallback),
        )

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

    def _foreign_root_error(self, request: dict[str, Any]) -> PersistenceError | None:
        if not isinstance(request, dict):
            return None
        parameters = request.get("parameters")
        if not isinstance(parameters, dict):
            return None
        raw = parameters.get("projectRoot")
        if not isinstance(raw, str) or raw.strip() == "":
            return None
        try:
            require_allowed_root(self._project_root, raw, self._allowlist)
        except PersistenceError as exc:
            return exc
        return None

    async def _is_cancelled(self, job_id: str) -> bool:
        return await asyncio.to_thread(cancel_requested, self._project_root, job_id)

    async def _sleep(self, seconds: float) -> None:
        try:
            await asyncio.wait_for(self._stop.wait(), timeout=seconds)
        except TimeoutError:
            return


def accept_node_stdout(
    project_root: Path,
    job_id: str,
    request: dict[str, Any],
    stdout: bytes,
    failure_code: str = "render_failed",
) -> str:
    """Publish a Node design.render result, or cancel without publishing."""
    return _accept_stdout(
        project_root,
        job_id,
        request,
        stdout,
        failure_code=failure_code,
        kind="node",
    )


def accept_child_stdout(
    project_root: Path,
    job_id: str,
    request: dict[str, Any],
    stdout: bytes,
    failure_code: str = "render_failed",
) -> str:
    """Publish a child result after exit 0, or cancel without publishing."""
    return _accept_stdout(
        project_root,
        job_id,
        request,
        stdout,
        failure_code=failure_code,
        kind="child",
    )


def _accept_stdout(
    project_root: Path,
    job_id: str,
    request: dict[str, Any],
    stdout: bytes,
    *,
    failure_code: str,
    kind: str,
) -> str:
    if cancel_requested(project_root, job_id):
        _mark_cancelled(project_root, job_id)
        return "cancelled"
    try:
        parsed = json.loads(stdout.decode("utf-8"))
        if not isinstance(parsed, dict):
            raise PersistenceError("worker stdout is not a JSON object", failure_code)
        if kind == "node":
            receipt = publish_node_render(project_root, request, parsed)
        else:
            receipt = publish_child_result(project_root, request, parsed)
    except (UnicodeDecodeError, json.JSONDecodeError):
        _mark_failed(project_root, job_id, failure_code, "worker returned invalid JSON")
        return "failed"
    except PersistenceError as exc:
        code = exc.code if exc.code else failure_code
        _mark_failed(project_root, job_id, code, exc.message)
        return "failed"
    if cancel_requested(project_root, job_id):
        _mark_cancelled(project_root, job_id)
        return "cancelled"
    finished = finish_job(
        project_root,
        job_id,
        state="succeeded",
        diagnostics=list(receipt.diagnostics),
        receipt=receipt,
    )
    if finished is not None and finished["state"] == "succeeded":
        return "succeeded"
    if cancel_requested(project_root, job_id):
        _mark_cancelled(project_root, job_id)
        return "cancelled"
    _mark_failed(project_root, job_id, "protocol", "job was not running when it finished")
    return "failed"


def _mark_failed(project_root: Path, job_id: str, code: str, error: str) -> None:
    finish_job(
        project_root,
        job_id,
        state="failed",
        diagnostics=[error],
        error_code=code,
        error_text=error,
    )


def _mark_cancelled(project_root: Path, job_id: str) -> None:
    finish_job(
        project_root,
        job_id,
        state="cancelled",
        diagnostics=["cancelled"],
    )


def _bounded_workers(workers: int) -> int:
    if workers < 0:
        raise PersistenceError("worker count cannot be negative", "invalid_request")
    if workers > _MAX_WORKERS:
        return _MAX_WORKERS
    return workers


def _repo_root() -> Path:
    # python/motif_server/api/runner.py -> repository root
    return Path(__file__).resolve().parents[3]


def _python_root() -> Path:
    # python/motif_server/api/runner.py -> python/
    return Path(__file__).resolve().parents[2]


def _worker_script() -> Path:
    override = os.environ.get("MOTIF_NODE_WORKER")
    if override:
        return Path(override)
    return _repo_root() / "packages" / "service" / "bin" / "worker.mjs"


def _python_child_argv() -> list[str] | None:
    override = os.environ.get("MOTIF_JOB_CHILD")
    if override:
        # Reject URLs before Path. Path("https://…") would collapse the scheme.
        if "://" in override:
            return None
        return [sys.executable, override]
    return [sys.executable, "-m", "motif_server.persistence.child"]


def _child_env() -> dict[str, str]:
    env = os.environ.copy()
    root = str(_python_root())
    prior = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = root if prior == "" else root + os.pathsep + prior
    env["PYTHONDONTWRITEBYTECODE"] = "1"
    return env


async def _read_stream(stream: asyncio.StreamReader) -> bytes:
    chunks: list[bytes] = []
    while True:
        block = await stream.read(65536)
        if not block:
            return b"".join(chunks)
        chunks.append(block)


def _worker_error_message(stdout: bytes, stderr: bytes, fallback: str) -> str:
    parsed = _stdout_object(stdout)
    if isinstance(parsed, dict) and isinstance(parsed.get("error"), str):
        return parsed["error"]
    text = stderr.decode("utf-8", errors="replace").strip()
    if text:
        return text
    return fallback


def _worker_error_code(stdout: bytes, default: str) -> str:
    parsed = _stdout_object(stdout)
    if isinstance(parsed, dict) and isinstance(parsed.get("code"), str):
        code = parsed["code"]
        if (
            code
            and len(code) <= 80
            and "\n" not in code
            and "\r" not in code
            and "\x00" not in code
        ):
            return code
    return default


def _stdout_object(stdout: bytes) -> object:
    try:
        return json.loads(stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None


def _project_root_param(parameters: dict[str, Any], fallback: Path) -> Path | str:
    value = parameters.get("projectRoot")
    if isinstance(value, str) and value.strip() != "":
        return value
    return fallback


def _require_str(parameters: dict[str, Any], key: str) -> str:
    value = parameters.get(key)
    if not isinstance(value, str) or value.strip() == "":
        raise PersistenceError(f"{key} is required", "invalid_request")
    return value


def _optional_str(parameters: dict[str, Any], key: str) -> str | None:
    value = parameters.get(key)
    if isinstance(value, str) and value.strip() != "":
        return value
    return None
