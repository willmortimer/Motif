"""Content-addressed artifact files.

Publication order is mandatory:

1. Hash the in-memory bytes and reject a declared digest that does not match.
2. Write a temp file in the destination directory (never the final path).
3. Re-hash the temp bytes and reject a mismatch. The final path is untouched.
4. fsync the temp file.
5. Atomically ``os.replace`` it onto the final path and fsync the directory.
6. The caller commits the SQLite row only after this returns.

A crash before the row commits may leave an orphan file. It must not leave a
successful row pointing at a missing or partial file.
"""

from __future__ import annotations

import os
import secrets
import threading
from dataclasses import dataclass
from pathlib import Path

from motif_server.persistence.errors import HashMismatchError, PersistenceError
from motif_server.persistence.jsonutil import is_sha256_hex, sha256_hex
from motif_server.persistence.layout import object_absolute_path, object_relative_path


@dataclass(frozen=True)
class PublishedObject:
    sha256: str
    relative_path: str
    absolute_path: Path
    byte_size: int


def publish_object(
    project_root: Path,
    data: bytes,
    *,
    expected_sha256: str | None = None,
) -> PublishedObject:
    """Publish ``data`` under ``.motif/objects/sha256/<aa>/<sha256>``."""
    if not isinstance(data, bytes):
        raise PersistenceError("artifact bytes are required", "invalid_request")
    digest = sha256_hex(data)
    if not is_sha256_hex(digest):
        raise HashMismatchError("payload sha256 is not 64 lowercase hex characters")
    if expected_sha256 is not None and expected_sha256 != digest:
        if not is_sha256_hex(expected_sha256):
            raise HashMismatchError("expected sha256 must be 64 lowercase hex characters")
        raise HashMismatchError(
            f"payload sha256 {digest} does not match expected {expected_sha256}"
        )

    final = object_absolute_path(project_root, digest)
    relative = object_relative_path(digest)
    if final.is_file():
        existing_hash = sha256_hex(final.read_bytes())
        if existing_hash != digest:
            raise HashMismatchError(
                f"object {digest} already exists with hash {existing_hash}"
            )
        return PublishedObject(digest, relative, final, len(data))
    if final.exists():
        raise PersistenceError(f"object path {relative} is not a file", "invalid_path")

    final.parent.mkdir(parents=True, exist_ok=True)
    temp_path = final.parent / (
        f".{digest}.{os.getpid()}.{threading.get_ident()}.{secrets.token_hex(4)}.tmp"
    )
    replaced = False
    try:
        _write_temp(temp_path, data)
        disk_hash = sha256_hex(temp_path.read_bytes())
        if disk_hash != digest:
            raise HashMismatchError(
                f"temp file sha256 {disk_hash} does not match payload {digest}"
            )
        _fsync_file(temp_path)
        # Final path is created here, only after the temp hash matched.
        os.replace(temp_path, final)
        replaced = True
        _fsync_directory(final.parent)
    except Exception:
        if not replaced:
            temp_path.unlink(missing_ok=True)
        raise

    confirmed_hash = sha256_hex(final.read_bytes())
    if confirmed_hash != digest:
        final.unlink(missing_ok=True)
        raise HashMismatchError(f"published file sha256 {confirmed_hash} does not match {digest}")
    return PublishedObject(digest, relative, final, len(data))


def read_object_bytes(project_root: Path, digest: str) -> bytes | None:
    """Return object bytes, or None when the file is absent.

    A file whose bytes do not hash to ``digest`` raises. Callers must not
    treat that as a hit.
    """
    if not is_sha256_hex(digest):
        raise HashMismatchError("sha256 must be 64 lowercase hex characters")
    path = object_absolute_path(project_root, digest)
    if not path.is_file():
        return None
    data = path.read_bytes()
    actual = sha256_hex(data)
    if actual != digest:
        raise HashMismatchError(f"artifact file sha256 {actual} does not match {digest}")
    return data


def _write_temp(path: Path, data: bytes) -> None:
    flags = os.O_CREAT | os.O_EXCL | os.O_WRONLY
    if hasattr(os, "O_NOFOLLOW"):
        flags |= os.O_NOFOLLOW
    descriptor = os.open(path, flags, 0o644)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(data)
            handle.flush()
    except Exception:
        path.unlink(missing_ok=True)
        raise


def _fsync_file(path: Path) -> None:
    descriptor = os.open(path, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def _fsync_directory(directory: Path) -> None:
    descriptor = os.open(directory, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)
