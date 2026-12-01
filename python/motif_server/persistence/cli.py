"""Stdlib JSON stdin/stdout interface for the Motif store.

``python -m motif_server.persistence {put,get,migrate}``

Requests and responses are JSON objects. Failures are JSON on stdout with
exit code 1. This module does not open a network socket.
"""

from __future__ import annotations

import base64
import binascii
import json
import sys
from typing import Any

from motif_server.persistence.cache_store import (
    get_cache_entry,
    media_type_for_meta,
    put_cache_entry,
)
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.jsonutil import canonical_json
from motif_server.persistence.layout import resolve_project_root
from motif_server.persistence.legacy import migrate_legacy_cache

_COMMANDS = frozenset({"put", "get", "migrate"})


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1 or args[0] not in _COMMANDS:
        _write_json(
            {
                "ok": False,
                "error": "expected command put, get, or migrate",
                "code": "usage",
            }
        )
        return 1
    try:
        request = _read_request()
        command = args[0]
        if command == "put":
            body = command_put(request)
        elif command == "get":
            body = command_get(request)
        else:
            body = command_migrate(request)
    except PersistenceError as exc:
        _write_json({"ok": False, "error": exc.message, "code": exc.code})
        return 1
    except Exception as exc:
        _write_json({"ok": False, "error": str(exc), "code": "internal"})
        return 1
    body["ok"] = True
    _write_json(body)
    return 0


def command_put(request: dict[str, Any]) -> dict[str, Any]:
    meta = _meta(request)
    media_type = request.get("mediaType", media_type_for_meta(meta))
    if not isinstance(media_type, str):
        raise PersistenceError("mediaType is invalid", "invalid_request")
    result = put_cache_entry(
        _project_root(request),
        key=_require_key(request),
        data=_decode_bytes(request),
        media_type=media_type,
        meta=meta,
        schema_version=_schema_version(request),
        uncacheable=_optional_bool(request, "uncacheable"),
        expected_sha256=_optional_sha(request),
    )
    if result.get("stored") is False:
        return {"stored": False, "uncacheable": True}
    return {
        "stored": True,
        "hash": result["hash"],
        "relativePath": result["relativePath"],
        "createdAt": result["createdAt"],
        "meta": result["meta"],
        "schemaVersion": result["schemaVersion"],
    }


def command_get(request: dict[str, Any]) -> dict[str, Any]:
    hit = get_cache_entry(_project_root(request), _require_key(request))
    if hit is None:
        return {"hit": False}
    data = hit["data"]
    if not isinstance(data, bytes):
        raise PersistenceError("cache hit is missing bytes", "protocol")
    return {
        "hit": True,
        "key": hit["key"],
        "hash": hit["hash"],
        "relativePath": hit["relativePath"],
        "bytesBase64": base64.b64encode(data).decode("ascii"),
        "createdAt": hit["createdAt"],
        "meta": hit["meta"],
        "schemaVersion": hit["schemaVersion"],
        "status": hit["status"],
    }


def command_migrate(request: dict[str, Any]) -> dict[str, Any]:
    return {"receipt": migrate_legacy_cache(_project_root(request))}


def _read_request() -> dict[str, Any]:
    raw = sys.stdin.buffer.read()
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise PersistenceError("request is not UTF-8", "invalid_request") from exc
    if text.strip() == "":
        raise PersistenceError("request body is empty", "invalid_request")
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise PersistenceError("request is not JSON", "invalid_request") from exc
    if not isinstance(parsed, dict):
        raise PersistenceError("request must be a JSON object", "invalid_request")
    return parsed


def _project_root(request: dict[str, Any]) -> Any:
    value = request.get("projectRoot")
    if not isinstance(value, str):
        raise PersistenceError("projectRoot is required", "invalid_request")
    return resolve_project_root(value)


def _require_key(request: dict[str, Any]) -> str:
    key = request.get("key")
    if not isinstance(key, str):
        raise PersistenceError("key is required", "invalid_request")
    return key


def _decode_bytes(request: dict[str, Any]) -> bytes:
    encoded = request.get("bytesBase64")
    if not isinstance(encoded, str):
        raise PersistenceError("bytesBase64 is required", "invalid_request")
    try:
        return base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise PersistenceError("bytesBase64 is invalid", "invalid_request") from exc


def _meta(request: dict[str, Any]) -> dict[str, Any]:
    if "meta" not in request:
        return {}
    meta = request["meta"]
    if not isinstance(meta, dict):
        raise PersistenceError("meta must be a JSON object", "invalid_request")
    return meta


def _schema_version(request: dict[str, Any]) -> int:
    if "schemaVersion" not in request:
        return 1
    value = request["schemaVersion"]
    if isinstance(value, bool) or not isinstance(value, int):
        raise PersistenceError("schemaVersion must be a positive integer", "invalid_request")
    return value


def _optional_bool(request: dict[str, Any], name: str) -> bool:
    if name not in request:
        return False
    value = request[name]
    if not isinstance(value, bool):
        raise PersistenceError(f"{name} must be a boolean", "invalid_request")
    return value


def _optional_sha(request: dict[str, Any]) -> str | None:
    if "expectedSha256" not in request:
        return None
    value = request["expectedSha256"]
    if not isinstance(value, str):
        raise PersistenceError("expectedSha256 must be a string", "invalid_request")
    return value


def _write_json(payload: dict[str, Any]) -> None:
    sys.stdout.write(canonical_json(payload))
    sys.stdout.write("\n")
    sys.stdout.flush()
