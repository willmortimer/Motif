"""``python -m motif_server.persistence.child``

One JSON object on stdin, one JSON object on stdout. The parent publishes and
finishes the job only after this process exits 0. Stray prints during the
operation are sent to stderr so they cannot corrupt the result.
"""

from __future__ import annotations

import json
import sys
from typing import Any

from motif_server.contracts.canonical import canonical_json
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root
from motif_server.persistence.staged import stage_receipt_outputs
from motif_server.reconstruction.errors import ReconstructionError
from motif_server.reconstruction.study import run_study_generate
from motif_server.references.errors import ReferenceError
from motif_server.references.segment import run_reference_segment
from motif_server.references.trace import run_reference_trace

_BODY_MARKERS = ("base64", "<svg", "data:image")


def main() -> int:
    stdout = sys.stdout
    code = 1
    payload: dict[str, Any] = {"ok": False, "code": "internal", "error": "child failed"}
    try:
        raw = sys.stdin.buffer.read()
        sys.stdout = sys.stderr
        try:
            code, payload = _execute(raw)
        except Exception as exc:
            code = 1
            payload = {"ok": False, "code": "internal", "error": _public_error(str(exc))}
    finally:
        sys.stdout = stdout
    _emit(payload)
    return code


def _execute(raw: bytes) -> tuple[int, dict[str, Any]]:
    try:
        parsed = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return 1, _error("invalid_request", "child stdin is not JSON")
    if not isinstance(parsed, dict):
        return 1, _error("invalid_request", "child stdin must be an object")
    request = parsed.get("request")
    if not isinstance(request, dict):
        return 1, _error("invalid_request", "request must be an object")
    try:
        root = resolve_project_root(parsed.get("projectRoot"))
    except PersistenceError as exc:
        return 1, _error(exc.code, exc.message)

    operation = request.get("operation")
    try:
        if operation == "reference.segment":
            result = run_reference_segment(root, request)
        elif operation == "reference.trace":
            result = run_reference_trace(root, request)
        elif operation == "study.generate":
            result = run_study_generate(root, request)
        else:
            name = operation if isinstance(operation, str) else "operation"
            return 1, _error("not_implemented", f"{name} is not implemented")
        staged = stage_receipt_outputs(root, result.receipt, _extra_blobs(result))
        return 0, {
            "ok": True,
            "receipt": result.receipt.model_dump(mode="json"),
            "staged": staged,
        }
    except ReferenceError as exc:
        return 1, _error(exc.code, exc.message)
    except ReconstructionError as exc:
        return 1, _error(exc.code, exc.message)
    except PersistenceError as exc:
        return 1, _error(exc.code, exc.message)
    except Exception as exc:
        return 1, _error(_failure_code(operation), str(exc))


def _extra_blobs(result: object) -> list[bytes]:
    blobs: list[bytes] = []
    source = getattr(result, "source", None)
    if isinstance(source, str):
        blobs.append(source.encode("utf-8"))
    svg = getattr(result, "svg", None)
    if isinstance(svg, str):
        blobs.append(svg.encode("utf-8"))
    geometry = getattr(result, "geometry", None)
    if isinstance(geometry, dict):
        blobs.append(canonical_json(geometry).encode("utf-8"))
    report = getattr(result, "report", None)
    as_dict = getattr(report, "as_dict", None)
    if callable(as_dict):
        body = as_dict()
        if isinstance(body, dict):
            blobs.append(canonical_json(body).encode("utf-8"))
    return blobs


def _failure_code(operation: object) -> str:
    if operation == "reference.segment":
        return "segment_failed"
    if operation == "reference.trace":
        return "trace_failed"
    if operation == "study.generate":
        return "study_failed"
    return "internal"


def _error(code: str, message: str) -> dict[str, Any]:
    safe = bool(code) and len(code) <= 80 and "\n" not in code and "\r" not in code
    return {"ok": False, "code": code if safe else "internal", "error": _public_error(message)}


def _public_error(message: str) -> str:
    text = message.strip()
    lowered = text.lower()
    if any(marker in lowered for marker in _BODY_MARKERS):
        return "omitted unsafe error"
    if len(text) > 500:
        return text[:500]
    return text


def _emit(payload: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload, separators=(",", ":")))
    sys.stdout.write("\n")
    sys.stdout.flush()


if __name__ == "__main__":
    raise SystemExit(main())
