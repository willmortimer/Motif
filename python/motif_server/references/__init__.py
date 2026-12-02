"""Immutable reference import, packs, ``reference.segment``, and ``reference.trace``.

Request parameters for ``reference.segment`` / ``reference.trace``:

- ``referencePath`` (required): local filesystem path to a raster (PNG/JPEG).
  URLs are rejected before ``Path`` (``://`` check). The file is copied into
  the content-addressed object store.
- ``kind`` (optional): ReferenceAssetKind, default ``generated-concept``.
- ``title`` (optional): human title; defaults to the file stem.
- ``strategy`` (trace only): ``faithful`` (VTracer) or ``regularized`` (fitter).
"""

from __future__ import annotations

from motif_server.references.errors import ReferenceError
from motif_server.references.import_raster import ImportedReference, import_raster
from motif_server.references.pack import load_reference_pack, parse_reference_pack_yaml
from motif_server.references.segment import run_reference_segment, segment_local_file
from motif_server.references.trace import run_reference_trace, trace_local_file

__all__ = [
    "ImportedReference",
    "ReferenceError",
    "import_raster",
    "load_reference_pack",
    "parse_reference_pack_yaml",
    "run_reference_segment",
    "run_reference_trace",
    "segment_local_file",
    "trace_local_file",
]
