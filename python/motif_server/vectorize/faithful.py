"""Faithful VTracer strategy: dense path approximation of the raster.

If the ``vtracer`` package cannot be imported, returns error code
``tracer_unavailable`` rather than guessing alternate binaries or paths.
"""

from __future__ import annotations

import tempfile
from dataclasses import dataclass
from pathlib import Path

from motif_server.references.errors import ReferenceError


@dataclass(frozen=True)
class FaithfulTraceResult:
    svg: str
    implementation: str


def trace_faithful(image_path: Path) -> FaithfulTraceResult:
    """Run VTracer on a local image path and return SVG text."""
    try:
        import vtracer
    except ImportError as exc:
        raise ReferenceError(
            "vtracer package is not installed; faithful tracing is unavailable",
            "tracer_unavailable",
        ) from exc

    if not image_path.is_file():
        raise ReferenceError(
            f"reference file was not found: {image_path}",
            "reference_not_found",
        )

    with tempfile.TemporaryDirectory(prefix="motif-vtracer-") as tmp:
        out_path = Path(tmp) / "trace.svg"
        try:
            # Prefer the stable file API; Config may exist on newer releases.
            if hasattr(vtracer, "convert_image_to_svg_py"):
                vtracer.convert_image_to_svg_py(
                    str(image_path),
                    str(out_path),
                    colormode="color",
                    hierarchical="stacked",
                    mode="spline",
                    filter_speckle=4,
                    path_precision=3,
                )
            elif hasattr(vtracer, "convert_file"):
                vtracer.convert_file(str(image_path), str(out_path))
            else:
                raise ReferenceError(
                    "vtracer package lacks a known conversion entry point",
                    "tracer_unavailable",
                )
        except ReferenceError:
            raise
        except Exception as exc:
            raise ReferenceError(f"vtracer failed: {exc}", "trace_failed") from exc

        if not out_path.is_file():
            raise ReferenceError("vtracer did not produce an SVG file", "trace_failed")
        svg = out_path.read_text(encoding="utf-8")

    if not svg.strip():
        raise ReferenceError("vtracer produced an empty SVG", "trace_failed")
    return FaithfulTraceResult(svg=svg, implementation="vtracer")
