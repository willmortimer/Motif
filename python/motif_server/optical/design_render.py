"""Synchronous Node ``design.render`` helper for optical study stops.

Mirrors the JobRunner Node worker path (``packages/service/bin/worker.mjs``)
without requiring a queued job. Returns PNG bytes for ``run_optical_study``.
Does not edit design modules; non-size overrides travel as ``argOverrides``.
"""

from __future__ import annotations

import base64
import binascii
import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex, sha256_hex
from motif_server.persistence.layout import resolve_project_root

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_DEFAULT_CANVAS = 256
_WORKER_TIMEOUT_SECONDS = 120.0


@dataclass(frozen=True)
class DesignRenderResult:
    """Typed ``design.render`` outcome from a single Node worker spawn."""

    png_bytes: bytes
    revision_hash: str
    render_identity: str | None
    renderer_metadata: tuple[str, ...]
    diagnostics: tuple[str, ...]
    construction: dict[str, Any] | None
    png_width: int | None = None
    png_height: int | None = None


def selector_for_design(design_id: str) -> str:
    """Accept ``design/variant`` or treat a bare id as ``{id}/primary``."""
    text = design_id.strip()
    if text == "":
        raise PersistenceError("designId is required", "invalid_request")
    if "/" in text:
        return text
    return f"{text}/primary"


def design_render(
    project_root: Path | str,
    *,
    selector: str,
    parameter: str,
    value: Any,
    size: int | None = None,
    project_id: str | None = None,
    raster_fit: str | None = None,
) -> DesignRenderResult:
    """Render once through the Node worker; return PNG + identity metadata."""
    root = resolve_project_root(project_root)
    sel = selector.strip()
    if sel == "":
        raise PersistenceError("selector is required", "invalid_request")
    if not isinstance(parameter, str) or parameter.strip() == "":
        raise PersistenceError("parameter is required", "invalid_request")

    param = parameter.strip()
    canvas = (
        _canvas_size(value)
        if _is_size_parameter(param)
        else _profile_size(size)
    )
    request = _operation_request(
        root=root,
        selector=sel,
        parameter=param,
        value=value,
        canvas=canvas,
        project_id=project_id or root.name or "project",
        raster_fit=raster_fit,
    )
    envelope = _spawn_node_worker(request)
    png = _png_from_envelope(envelope)
    diagnostics_raw = envelope.get("diagnostics")
    diagnostics_list: list[str] = []
    if isinstance(diagnostics_raw, list):
        diagnostics_list = [item for item in diagnostics_raw if isinstance(item, str)]
    revision_hash, render_identity, renderer_metadata = _identities_from_diagnostics(
        diagnostics_list
    )
    construction = _construction_from_outputs(envelope.get("outputs"))
    png_width, png_height = _png_size_from_diagnostics(diagnostics_list)
    return DesignRenderResult(
        png_bytes=png,
        revision_hash=revision_hash,
        render_identity=render_identity,
        renderer_metadata=renderer_metadata,
        diagnostics=tuple(diagnostics_list),
        construction=construction,
        png_width=png_width,
        png_height=png_height,
    )


def design_render_png(
    project_root: Path | str,
    *,
    selector: str,
    parameter: str,
    value: Any,
    size: int | None = None,
    project_id: str | None = None,
) -> bytes:
    """Render one stop through the Node design.render worker; return PNG bytes."""
    return design_render(
        project_root,
        selector=selector,
        parameter=parameter,
        value=value,
        size=size,
        project_id=project_id,
    ).png_bytes


def make_design_render_callback(
    project_root: Path | str,
    *,
    selector: str,
    parameter: str,
    size: int | None = None,
    project_id: str | None = None,
):
    """Build a ``(value) -> bytes`` callback for ``run_optical_study``."""

    def _render(value: Any) -> bytes:
        return design_render_png(
            project_root,
            selector=selector,
            parameter=parameter,
            value=value,
            size=size,
            project_id=project_id,
        )

    return _render


def _canvas_size(value: Any) -> int:
    try:
        size = int(value)
    except (TypeError, ValueError):
        return _DEFAULT_CANVAS
    if size < 1:
        return _DEFAULT_CANVAS
    return size


def _profile_size(size: int | None) -> int:
    if size is None:
        return _DEFAULT_CANVAS
    try:
        value = int(size)
    except (TypeError, ValueError):
        return _DEFAULT_CANVAS
    if value < 1:
        return _DEFAULT_CANVAS
    return value


def _operation_request(
    *,
    root: Path,
    selector: str,
    parameter: str,
    value: Any,
    canvas: int,
    project_id: str,
    raster_fit: str | None = None,
) -> dict[str, Any]:
    # Size-like sweeps change the render profile only and keep variant.args.
    # Other parameters send argOverrides={parameter: value} so the Node worker
    # merges that one key onto the variant argument map. Never rewrites the
    # design module on disk.
    parameters: dict[str, Any] = {
        "projectRoot": str(root.resolve()),
        "selector": selector,
        "formats": ["png"],
    }
    if not _is_size_parameter(parameter):
        parameters["argOverrides"] = {parameter: value}
    if raster_fit == "aspect":
        parameters["rasterFit"] = "aspect"
    return {
        "schemaVersion": 1,
        "projectId": project_id,
        "operation": "design.render",
        "inputs": [],
        "parameters": parameters,
        "profile": {
            "schemaVersion": 1,
            "id": "optical-study",
            "width": canvas,
            "height": canvas,
            "format": "png",
            "background": None,
            "renderer": "node",
            "rendererVersion": "optical-study",
        },
    }


def _is_size_parameter(parameter: str) -> bool:
    key = parameter.strip().lower()
    return key in {"size", "width", "height", "px", "pixels"}


def _repo_root() -> Path:
    # Checkout-relative fallback only when MOTIF_NODE_WORKER is unset.
    # python/motif_server/optical/design_render.py -> repository root
    return Path(__file__).resolve().parents[3]


def _worker_script() -> Path:
    override = os.environ.get("MOTIF_NODE_WORKER")
    if override:
        return Path(override)
    return _repo_root() / "packages" / "service" / "bin" / "worker.mjs"


def _spawn_node_worker(request: dict[str, Any]) -> dict[str, Any]:
    script = _worker_script()
    if not script.is_file():
        raise PersistenceError(
            f"Node worker is not available at {script}",
            "worker_start",
        )
    node = os.environ.get("MOTIF_NODE", "node")
    env = os.environ.copy()
    env["NODE_NO_WARNINGS"] = "1"
    # Prefer the worker script's checkout as cwd when MOTIF_NODE_WORKER is set.
    # Do not assume parents[3] of this installed Python file is a git checkout.
    if os.environ.get("MOTIF_NODE_WORKER"):
        worker_root = script.resolve().parents[3]
    else:
        worker_root = _repo_root()
    try:
        completed = subprocess.run(
            [node, str(script)],
            input=json.dumps(request).encode("utf-8"),
            capture_output=True,
            cwd=str(worker_root),
            env=env,
            timeout=_WORKER_TIMEOUT_SECONDS,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise PersistenceError("Node worker timed out", "worker_start") from exc
    except OSError as exc:
        raise PersistenceError(
            f"Node worker failed to start: {exc}",
            "worker_start",
        ) from exc

    if completed.returncode != 0:
        parsed = _stdout_object(completed.stdout)
        if isinstance(parsed, dict):
            code = parsed.get("code")
            error = parsed.get("error")
            if isinstance(code, str) and isinstance(error, str):
                raise PersistenceError(error, code)
        stderr = completed.stderr.decode("utf-8", errors="replace").strip()
        message = stderr if stderr else "Node worker failed"
        raise PersistenceError(message, "render_failed")

    try:
        parsed = json.loads(completed.stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise PersistenceError(
            "Node worker returned invalid JSON",
            "render_failed",
        ) from exc
    if not isinstance(parsed, dict):
        raise PersistenceError(
            "Node worker stdout is not a JSON object",
            "render_failed",
        )
    return parsed


def _png_from_envelope(envelope: dict[str, Any]) -> bytes:
    if envelope.get("ok") is not True or envelope.get("operation") != "design.render":
        code = envelope.get("code")
        error = envelope.get("error")
        if not isinstance(code, str) or code.strip() == "":
            code = "render_failed"
        if not isinstance(error, str) or error.strip() == "":
            error = "design.render was not successful"
        raise PersistenceError(error, code)

    outputs = envelope.get("outputs")
    if not isinstance(outputs, list) or len(outputs) == 0:
        raise PersistenceError("design.render returned no staged outputs", "render_failed")

    for item in outputs:
        decoded = _decode_staged_png(item)
        if decoded is not None:
            return decoded
    raise PersistenceError(
        "design.render returned no PNG output for optical study",
        "render_failed",
    )


def _identities_from_diagnostics(
    diagnostics: list[str],
) -> tuple[str, str | None, tuple[str, ...]]:
    """Extract revision hash, render identity, and renderer metadata lines."""
    revision: str | None = None
    render_identity: str | None = None
    renderer_metadata: list[str] = []
    for item in diagnostics:
        if item.startswith("revisionHash "):
            value = item[len("revisionHash ") :].strip()
            if is_sha256_hex(value) and revision is None:
                revision = value
        elif item.startswith("renderIdentity "):
            value = item[len("renderIdentity ") :].strip()
            if is_sha256_hex(value) and render_identity is None:
                render_identity = value
        elif item.startswith("renderer "):
            renderer_metadata.append(item)
    if revision is not None:
        return revision, render_identity, tuple(renderer_metadata)
    if render_identity is not None:
        return render_identity, render_identity, tuple(renderer_metadata)
    raise PersistenceError(
        "design.render envelope did not include revisionHash or renderIdentity",
        "render_failed",
    )


def _png_size_from_diagnostics(diagnostics: list[str]) -> tuple[int | None, int | None]:
    """Parse ``artifact png <w> <h> …`` from Node diagnostics when present."""
    for item in diagnostics:
        if not item.startswith("artifact png "):
            continue
        parts = item.split()
        # artifact png <width> <height> <path>
        if len(parts) < 4:
            continue
        try:
            width = int(parts[2])
            height = int(parts[3])
        except ValueError:
            continue
        if width > 0 and height > 0:
            return width, height
    return None, None


def _construction_from_outputs(outputs: object) -> dict[str, Any] | None:
    """Decode a construction graph from staged worker outputs, if present."""
    if not isinstance(outputs, list):
        return None
    for item in outputs:
        if not isinstance(item, dict):
            continue
        output_id = item.get("id")
        media_type = item.get("mediaType")
        id_text = output_id if isinstance(output_id, str) else ""
        is_construction = id_text.startswith("construction:") or (
            isinstance(media_type, str)
            and media_type == "application/json"
            and "construction" in id_text
        )
        if not is_construction:
            continue
        decoded = _decode_staged_bytes(item)
        if decoded is None:
            continue
        try:
            parsed = json.loads(decoded.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            continue
        if not isinstance(parsed, dict):
            continue
        if "nodes" not in parsed or "relationships" not in parsed:
            continue
        return parsed
    return None


def _decode_staged_bytes(item: dict[str, Any]) -> bytes | None:
    digest = item.get("sha256")
    declared = item.get("bytes")
    encoded = item.get("base64")
    if not is_sha256_hex(digest):
        return None
    if isinstance(declared, bool) or not isinstance(declared, int) or declared < 0:
        return None
    if not isinstance(encoded, str) or encoded.strip() == "":
        return None
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        return None
    if sha256_hex(data) != digest or len(data) != declared:
        return None
    return data


def _decode_staged_png(item: object) -> bytes | None:
    if not isinstance(item, dict):
        return None
    media_type = item.get("mediaType")
    if not isinstance(media_type, str):
        return None
    if media_type not in {"image/png", "image/webp", "image/jpeg"}:
        return None
    digest = item.get("sha256")
    declared = item.get("bytes")
    encoded = item.get("base64")
    if not is_sha256_hex(digest):
        raise PersistenceError("staged sha256 is invalid", "render_failed")
    if isinstance(declared, bool) or not isinstance(declared, int) or declared < 0:
        raise PersistenceError("staged byte length is invalid", "render_failed")
    if not isinstance(encoded, str) or encoded.strip() == "":
        raise PersistenceError("staged base64 is missing", "render_failed")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise PersistenceError("staged base64 could not be decoded", "render_failed") from exc
    actual = sha256_hex(data)
    if actual != digest:
        raise PersistenceError("staged sha256 does not match payload", "hash_mismatch")
    if len(data) != declared:
        raise PersistenceError("staged byte length does not match payload", "hash_mismatch")
    if media_type == "image/png" and not data.startswith(_PNG_SIGNATURE):
        raise PersistenceError("staged PNG signature mismatch", "render_failed")
    return data


def _stdout_object(stdout: bytes) -> object:
    try:
        return json.loads(stdout.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None
