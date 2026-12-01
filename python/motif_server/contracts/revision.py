from __future__ import annotations

from typing import Any

from motif_server.contracts.canonical import canonical_json, sha256_hex


def design_revision_hash(input: dict[str, Any]) -> str:
    """Hash a design revision. dependencyDigest is sources and assets, not args."""
    return sha256_hex(canonical_json(input))


def render_identity_hash(input: dict[str, Any]) -> str:
    """Hash a render identity: design revision plus full profile content."""
    return sha256_hex(canonical_json(input))


def revision_hash(input: dict[str, Any]) -> str:
    """Deterministic revision identity: sha256 hex of canonical JSON of the hash input.

    Expected keys (excludes revisionHash):
    schemaVersion, projectId, designId, variantId, sourceDigest,
    dependencyDigest, resolvedArgs, renderProfileId.
    Does not write files.
    """
    return sha256_hex(canonical_json(input))
