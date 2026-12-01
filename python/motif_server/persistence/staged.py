"""Publish worker and child bytes before a job receipt may name them.

The caller decodes base64, checks sha256 and length, then ``publish_object``.
A receipt is returned only after the stored file matches those bytes. This
module does not mark a job succeeded; the runner does that after publish.
"""

from __future__ import annotations

import base64
import binascii
from typing import Any

from pydantic import ValidationError

from motif_server.contracts.canonical import canonical_json, sha256_hex
from motif_server.contracts.models import ArtifactRef, OperationReceipt
from motif_server.persistence.artifacts import publish_object, read_object_bytes
from motif_server.persistence.errors import HashMismatchError, PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex
from motif_server.persistence.layout import resolve_project_root

_BODY_MARKERS = ("base64", "<svg", "data:image")


class StagedPayloadError(PersistenceError):
    """Worker or child JSON is not safe to publish."""


def stage_receipt_outputs(
    project_root: Any,
    receipt: OperationReceipt,
    extra_blobs: list[bytes],
) -> list[dict[str, Any]]:
    """Base64 records for ``receipt.outputs``.

    Prefer bytes already in the object store. ``extra_blobs`` covers outputs
    that were hashed but not published (the adopted design source). Every
    record's digest and length must match the receipt before it is returned.
    """
    root = resolve_project_root(project_root)
    staged: list[dict[str, Any]] = []
    for ref in receipt.outputs:
        data = _bytes_for_ref(root, ref, extra_blobs)
        record = _record(ref.id, data, ref.mediaType)
        if record["sha256"] != ref.sha256 or record["bytes"] != ref.bytes:
            raise HashMismatchError(f"output {ref.id} bytes do not match the receipt")
        staged.append(record)
    return staged


def publish_node_render(
    project_root: Any,
    request: dict[str, Any],
    envelope: dict[str, Any],
) -> OperationReceipt:
    """Verify a design.render envelope, publish each output, and build the receipt."""
    root = resolve_project_root(project_root)
    if request.get("operation") != "design.render":
        raise StagedPayloadError("staged render is only valid for design.render", "protocol")
    if envelope.get("ok") is not True or envelope.get("operation") != "design.render":
        raise StagedPayloadError("design.render worker result was not successful", "render_failed")
    raw_outputs = envelope.get("outputs")
    if not isinstance(raw_outputs, list) or len(raw_outputs) == 0:
        raise StagedPayloadError("design.render returned no staged outputs", "render_failed")

    refs: list[ArtifactRef] = []
    for item in raw_outputs:
        decoded = _decode_staged(item)
        published = publish_object(root, decoded["data"], expected_sha256=decoded["sha256"])
        _require_stored(root, published.sha256, decoded["data"])
        refs.append(
            ArtifactRef(
                schemaVersion=1,
                id=decoded["id"],
                sha256=published.sha256,
                mediaType=decoded["mediaType"],
                bytes=published.byte_size,
            )
        )
    implementation = envelope.get("implementation")
    if not isinstance(implementation, str) or implementation.strip() == "":
        implementation = "node:@motif/renderer"
    return OperationReceipt(
        schemaVersion=1,
        operation="design.render",
        requestHash=sha256_hex(canonical_json(request)),
        cache="miss",
        inputs=[],
        outputs=refs,
        implementation=implementation,
        timingsMs=_timings(envelope.get("timingsMs")),
        diagnostics=_diagnostics(envelope.get("diagnostics")),
    )


def publish_child_result(
    project_root: Any,
    request: dict[str, Any],
    payload: dict[str, Any],
) -> OperationReceipt:
    """Verify a child JSON result and publish its staged outputs.

    Inputs must already be in the object store. Outputs are published here,
    only after each staged digest matches the receipt. The returned receipt's
    output hashes are the hashes ``publish_object`` confirmed.
    """
    root = resolve_project_root(project_root)
    if payload.get("ok") is not True:
        code = payload.get("code")
        error = payload.get("error")
        if not isinstance(code, str) or code.strip() == "":
            code = "render_failed"
        if not isinstance(error, str) or error.strip() == "":
            error = "child failed"
        raise StagedPayloadError(_public_error(error), _public_code(code, "render_failed"))

    try:
        receipt = OperationReceipt.model_validate(payload.get("receipt"))
    except ValidationError as exc:
        raise StagedPayloadError("child receipt was invalid", "render_failed") from exc
    operation = request.get("operation")
    if receipt.operation != operation:
        raise StagedPayloadError("child receipt operation does not match the job", "protocol")

    raw_staged = payload.get("staged")
    if not isinstance(raw_staged, list) or len(raw_staged) != len(receipt.outputs):
        raise StagedPayloadError("staged outputs do not match the receipt", "hash_mismatch")

    decoded_rows: list[dict[str, Any]] = []
    for item, ref in zip(raw_staged, receipt.outputs, strict=True):
        decoded = _decode_staged(item)
        if (
            decoded["id"] != ref.id
            or decoded["sha256"] != ref.sha256
            or decoded["mediaType"] != ref.mediaType
            or len(decoded["data"]) != ref.bytes
        ):
            raise HashMismatchError(f"staged output {ref.id} does not match the receipt")
        decoded_rows.append(decoded)

    for ref in receipt.inputs:
        existing = read_object_bytes(root, ref.sha256)
        if existing is None or len(existing) != ref.bytes:
            raise PersistenceError(f"receipt input {ref.id} is not published", "missing_object")

    outputs: list[ArtifactRef] = []
    for decoded, ref in zip(decoded_rows, receipt.outputs, strict=True):
        published = publish_object(root, decoded["data"], expected_sha256=decoded["sha256"])
        _require_stored(root, published.sha256, decoded["data"])
        if published.sha256 != ref.sha256 or published.byte_size != ref.bytes:
            raise HashMismatchError(f"published output {ref.id} does not match the receipt")
        outputs.append(
            ArtifactRef(
                schemaVersion=1,
                id=ref.id,
                sha256=published.sha256,
                mediaType=ref.mediaType,
                bytes=published.byte_size,
            )
        )
    return receipt.model_copy(
        update={
            "requestHash": sha256_hex(canonical_json(request)),
            "outputs": outputs,
        }
    )


def _bytes_for_ref(project_root: Any, ref: ArtifactRef, extra_blobs: list[bytes]) -> bytes:
    stored = read_object_bytes(project_root, ref.sha256)
    if stored is not None:
        if len(stored) != ref.bytes:
            raise HashMismatchError(f"output {ref.id} length does not match the receipt")
        return stored
    for blob in extra_blobs:
        if sha256_hex(blob) == ref.sha256 and len(blob) == ref.bytes:
            return blob
    raise PersistenceError(f"output {ref.id} was not available to stage", "missing_object")


def _record(artifact_id: str, data: bytes, media_type: str) -> dict[str, Any]:
    return {
        "id": artifact_id,
        "sha256": sha256_hex(data),
        "mediaType": media_type,
        "bytes": len(data),
        "base64": base64.b64encode(data).decode("ascii"),
    }


def _decode_staged(item: object) -> dict[str, Any]:
    if not isinstance(item, dict):
        raise StagedPayloadError("staged output must be an object", "render_failed")
    artifact_id = _artifact_id(item.get("id"))
    digest = item.get("sha256")
    media_type = item.get("mediaType")
    declared = item.get("bytes")
    encoded = item.get("base64")
    if not is_sha256_hex(digest):
        raise HashMismatchError("staged sha256 must be 64 lowercase hex characters")
    if not isinstance(media_type, str) or media_type.strip() == "":
        raise StagedPayloadError("staged mediaType is invalid", "render_failed")
    if any(char in media_type for char in "\r\n\x00"):
        raise StagedPayloadError("staged mediaType is invalid", "render_failed")
    if isinstance(declared, bool) or not isinstance(declared, int) or declared < 0:
        raise StagedPayloadError("staged byte length is invalid", "render_failed")
    if not isinstance(encoded, str) or encoded.strip() == "":
        raise StagedPayloadError("staged base64 is missing", "render_failed")
    try:
        data = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise StagedPayloadError("staged base64 could not be decoded", "render_failed") from exc
    actual = sha256_hex(data)
    if actual != digest:
        raise HashMismatchError(f"staged sha256 {actual} does not match declared {digest}")
    if len(data) != declared:
        raise HashMismatchError("staged byte length does not match the payload")
    return {
        "id": artifact_id,
        "sha256": actual,
        "mediaType": media_type,
        "data": data,
    }


def _require_stored(project_root: Any, digest: str, data: bytes) -> None:
    stored = read_object_bytes(project_root, digest)
    if stored != data:
        raise HashMismatchError("published object bytes do not match the staged payload")


def _artifact_id(value: object) -> str:
    if not isinstance(value, str) or value == "" or len(value) > 200:
        raise StagedPayloadError("artifact id must be a short string", "protocol")
    if any(marker in value.lower() for marker in _BODY_MARKERS):
        raise StagedPayloadError("artifact id contains inline content", "protocol")
    return value


def _timings(value: object) -> dict[str, float]:
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise StagedPayloadError("timingsMs must be an object", "render_failed")
    timings: dict[str, float] = {}
    for key, item in value.items():
        if not isinstance(key, str) or isinstance(item, bool) or not isinstance(item, (int, float)):
            raise StagedPayloadError("timingsMs values must be numbers", "render_failed")
        timings[key] = float(item)
    return timings


def _diagnostics(value: object) -> list[str]:
    if value is None:
        return []
    if not isinstance(value, list) or any(not isinstance(item, str) for item in value):
        raise StagedPayloadError("diagnostics must be a list of strings", "render_failed")
    return [str(item) for item in value]


def _public_code(code: str, default: str) -> str:
    if len(code) > 80 or any(char in code for char in "\r\n\x00 "):
        return default
    return code


def _public_error(message: str) -> str:
    text = message.strip()
    lowered = text.lower()
    if any(marker in lowered for marker in _BODY_MARKERS):
        return "omitted unsafe error"
    if len(text) > 500:
        return text[:500]
    return text
