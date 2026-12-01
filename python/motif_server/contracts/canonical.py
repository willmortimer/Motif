from __future__ import annotations

import hashlib
import json
from typing import Any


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