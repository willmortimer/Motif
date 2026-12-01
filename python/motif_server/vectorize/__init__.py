"""Trace strategies: faithful (VTracer) and regularized (primitive fitting)."""

from __future__ import annotations

from motif_server.vectorize.faithful import FaithfulTraceResult, trace_faithful
from motif_server.vectorize.regularized import RegularizedTraceResult, trace_regularized

__all__ = [
    "FaithfulTraceResult",
    "RegularizedTraceResult",
    "trace_faithful",
    "trace_regularized",
]
