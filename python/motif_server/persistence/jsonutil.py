"""Stdlib canonical JSON and SHA-256.

Behavior matches ``motif_server.contracts.canonical``. This copy stays here so
the persistence CLI does not import Pydantic.
"""

from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone
from typing import Any

_SHA256_HEX = re.compile(r"^[0-9a-f]{64}$")


def canonical_json(value: Any) -> str:
    """Deterministic JSON: sorted object keys; arrays preserve order."""
    return json.dumps(_canonicalize(value), separators=(",", ":"))


def _canonicalize(value: Any) -> Any:
    if value is None or not isinstance(value, (dict, list)):
        return value
    if isinstance(value, list):
        return [_canonicalize(item) for item in value]
    return {key: _canonicalize(value[key]) for key in sorted(value)}


def sha256_hex(data: str | bytes) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha256(data).hexdigest()


def is_sha256_hex(value: object) -> bool:
    return isinstance(value, str) and _SHA256_HEX.fullmatch(value) is not None


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
