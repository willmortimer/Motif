"""Board render route. Spawns the Node board worker and publishes SVG artifacts."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from motif_server.api.binding import require_allowed_root
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex, sha256_hex
from motif_server.persistence.layout import resolve_project_root


class BoardRenderError(PersistenceError):
    """Board render failed before publish."""


class BoardRenderBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    projectRoot: str = Field(min_length=1)
    boardId: str = Field(min_length=1)
    selector: str | None = None


def _repo_root() -> Path:
    # python/motif_server/api/boards.py -> repository root
    return Path(__file__).resolve().parents[3]


def _board_worker_script() -> Path:
    override = os.environ.get("MOTIF_BOARD_WORKER")
    if override:
        return Path(override)
    return _repo_root() / "packages" / "service" / "bin" / "board-worker.mjs"


def _spawn_board_worker(payload: dict[str, Any]) -> dict[str, Any]:
    script = _board_worker_script()
    if not script.is_file():
        raise BoardRenderError(
            f"board worker is not available at {script}",
            "worker_start",
        )
    node = os.environ.get("MOTIF_NODE", "node")
    env = os.environ.copy()
    env["NODE_NO_WARNINGS"] = "1"
    try:
        completed = subprocess.run(
            [node, str(script)],
            input=json.dumps(payload).encode("utf-8"),
            capture_output=True,
            cwd=str(_repo_root()),
            env=env,
            timeout=120.0,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise BoardRenderError("board worker timed out", "worker_start") from exc
    except OSError as exc:
        raise BoardRenderError(f"board worker failed to start: {exc}", "worker_start") from exc

    if completed.returncode != 0:
        parsed = _stdout_object(completed.stdout)
        if isinstance(parsed, dict):
            code = parsed.get("code")
            error = parsed.get("error")
            if isinstance(code, str) and isinstance(error, str):
                raise BoardRenderError(error, code)
        stderr = completed.stderr.decode("utf-8", errors="replace").strip()
        message = stderr if stderr else "board worker failed"
        raise BoardRenderError(message, "render_failed")

    try:
        parsed = json.loads(completed.stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise BoardRenderError("board worker returned invalid JSON", "render_failed") from exc
    if not isinstance(parsed, dict):
        raise BoardRenderError("board worker stdout is not a JSON object", "render_failed")
    return parsed


def _stdout_object(stdout: bytes) -> object:
    try:
        return json.loads(stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None


def render_board(
    project_root: Any,
    *,
    board_id: str,
    selector: str | None = None,
) -> dict[str, Any]:
    """Render a board via Node, publish SVG bytes, and return the API envelope."""
    root = resolve_project_root(project_root)
    board = board_id.strip()
    if board == "":
        raise BoardRenderError("boardId is required", "invalid_request")

    payload: dict[str, Any] = {
        "projectRoot": str(root.resolve()),
        "boardId": board,
    }
    if selector is not None and selector.strip() != "":
        payload["selector"] = selector.strip()

    envelope = _spawn_board_worker(payload)
    if envelope.get("ok") is not True:
        code = envelope.get("code")
        error = envelope.get("error")
        if not isinstance(code, str) or code.strip() == "":
            code = "render_failed"
        if not isinstance(error, str) or error.strip() == "":
            error = "board render failed"
        raise BoardRenderError(error, code)

    svg = envelope.get("svg")
    digest = envelope.get("sha256")
    if not isinstance(svg, str) or svg == "":
        raise BoardRenderError("board worker returned no svg", "render_failed")
    if not isinstance(digest, str) or not is_sha256_hex(digest):
        raise BoardRenderError("board worker returned invalid sha256", "render_failed")

    data = svg.encode("utf-8")
    actual = sha256_hex(data)
    if actual != digest:
        raise BoardRenderError("board worker sha256 does not match svg bytes", "hash_mismatch")

    publish_object(root, data, expected_sha256=digest)
    return {
        "ok": True,
        "operation": "board.render",
        "boardId": board,
        "sha256": digest,
        "mediaType": "image/svg+xml",
    }


def board_parameters_from_request(
    request: dict[str, Any],
    default_root: Path,
) -> tuple[Path, str, str | None]:
    parameters = request.get("parameters")
    if not isinstance(parameters, dict):
        parameters = {}
    project_raw = parameters.get("projectRoot")
    if isinstance(project_raw, str) and project_raw.strip() != "":
        root = resolve_project_root(project_raw)
    else:
        root = resolve_project_root(default_root)
    board_id = parameters.get("boardId")
    if not isinstance(board_id, str) or board_id.strip() == "":
        raise BoardRenderError("board.render requires parameters.boardId", "invalid_request")
    selector = parameters.get("selector")
    if selector is not None and not isinstance(selector, str):
        selector = None
    return root, board_id.strip(), selector


def build_boards_router() -> APIRouter:
    router = APIRouter(tags=["boards"])

    @router.post("/api/v1/boards/render")
    def render(body: BoardRenderBody, request: Request) -> dict[str, Any]:
        require_allowed_root(
            request.app.state.project_root,
            body.projectRoot,
            request.app.state.allowlist,
        )
        try:
            return render_board(
                body.projectRoot,
                board_id=body.boardId,
                selector=body.selector,
            )
        except BoardRenderError as exc:
            status = 400 if exc.code in {"invalid_request", "hash_mismatch"} else 500
            raise HTTPException(
                status_code=status,
                detail={"error": exc.message, "code": exc.code},
            ) from exc

    return router