"""Optical parameter studies: render, publish, and measure per stop.

Does not edit design modules. The gallery may select a winner later; this
module only retains published artifacts and advisory measurements.

HTTP studies supply a ``design.render`` callback from
``motif_server.optical.design_render``. Tests inject a local PNG callback.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import cv2
import numpy as np

from motif_server.contracts.models import OpticalStudy, OpticalStudyStop
from motif_server.optical.measure import measure_optical
from motif_server.persistence.artifacts import publish_object
from motif_server.persistence.errors import PersistenceError
from motif_server.persistence.layout import resolve_project_root

_PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
_DEFAULT_SIZE_STOPS: tuple[int, ...] = (16, 24, 32, 48, 64)
_SVG_MASK_SIZE = 64

RenderFn = Callable[[Any], bytes]


def default_size_stops() -> list[int]:
    """Default stop values for a size / optical-survival study."""
    return list(_DEFAULT_SIZE_STOPS)


class OpticalStudyRunner:
    """Run a parameter sweep with an injected render callback."""

    def __init__(self, stops: Sequence[Any], render: RenderFn) -> None:
        if not isinstance(stops, Sequence) or isinstance(stops, (str, bytes)):
            raise PersistenceError("stops must be a sequence of values", "invalid_request")
        if len(stops) == 0:
            raise PersistenceError("stops must not be empty", "invalid_request")
        if not callable(render):
            raise PersistenceError("render callback is required", "invalid_request")
        self._stops = list(stops)
        self._render = render

    def run(
        self,
        project_root: Path | str,
        *,
        design_id: str,
        parameter: str,
    ) -> OpticalStudy:
        return run_optical_study(
            project_root,
            design_id=design_id,
            parameter=parameter,
            stops=self._stops,
            render=self._render,
        )


def run_optical_study(
    project_root: Path | str,
    *,
    design_id: str,
    parameter: str,
    stops: Sequence[Any],
    render: RenderFn,
    selector: str | None = None,
) -> OpticalStudy:
    """Publish each stop's render and attach optical measurements.

    Prefer a ``render`` callback that returns PNG bytes. Non-PNG payloads are
    treated as SVG: the SVG bytes are published as the stop artifact, then a
    simple alpha-mask PNG is synthesized for ``measure_optical``.

    Size-like parameters reject a stop whose decoded PNG width/height differ
    from the requested stop size. When every stop renders as PNG, those stops
    are composed into one horizontal contact-sheet PNG, published, and
    ``contactSheetArtifactId`` is set. Otherwise it stays unset.
    """
    if not isinstance(design_id, str) or design_id.strip() == "":
        raise PersistenceError("designId is required", "invalid_request")
    if not isinstance(parameter, str) or parameter.strip() == "":
        raise PersistenceError("parameter is required", "invalid_request")
    if not isinstance(stops, Sequence) or isinstance(stops, (str, bytes)):
        raise PersistenceError("stops must be a sequence of values", "invalid_request")
    if len(stops) == 0:
        raise PersistenceError("stops must not be empty", "invalid_request")
    if not callable(render):
        raise PersistenceError("render callback is required", "invalid_request")

    root = resolve_project_root(project_root)
    param = parameter.strip()
    check_size = _is_size_parameter(param)
    study_stops: list[OpticalStudyStop] = []
    stop_png_bytes: list[bytes] = []
    all_stops_png = True
    for value in stops:
        data = render(value)
        if not isinstance(data, bytes) or len(data) == 0:
            raise PersistenceError(
                "render callback must return non-empty bytes",
                "invalid_request",
            )
        if data.startswith(_PNG_SIGNATURE):
            stop_png_bytes.append(data)
        else:
            all_stops_png = False
        rgba = _rgba_for_measurement(data)
        if check_size:
            expected = _expected_size(value)
            height, width = rgba.shape[:2]
            if width != expected or height != expected:
                raise PersistenceError(
                    f"size stop {value} PNG dimensions {width}x{height} "
                    f"differ from requested {expected}",
                    "invalid_request",
                )
        published = publish_object(root, data)
        report = measure_optical(rgba, artifact_sha256=published.sha256)
        study_stops.append(
            OpticalStudyStop(
                parameter=parameter,
                value=value,
                artifactSha256=published.sha256,
                measurements=report.measurements,
            )
        )

    contact_sheet_artifact_id: str | None = None
    if all_stops_png and len(stop_png_bytes) == len(study_stops):
        sheet_png = _compose_contact_sheet_png(stop_png_bytes)
        contact_sheet_artifact_id = publish_object(root, sheet_png).sha256

    return OpticalStudy(
        schemaVersion=1,
        designId=design_id,
        parameter=parameter,
        stops=study_stops,
        selector=selector,
        contactSheetArtifactId=contact_sheet_artifact_id,
    )


def _is_size_parameter(parameter: str) -> bool:
    key = parameter.strip().lower()
    return key in {"size", "width", "height", "px", "pixels"}


def _expected_size(value: Any) -> int:
    try:
        size = int(value)
    except (TypeError, ValueError) as exc:
        raise PersistenceError(
            f"size stop value must be a positive integer, got {value!r}",
            "invalid_request",
        ) from exc
    if size < 1:
        raise PersistenceError(
            f"size stop value must be a positive integer, got {value!r}",
            "invalid_request",
        )
    return size


def _rgba_for_measurement(data: bytes) -> np.ndarray:
    if data.startswith(_PNG_SIGNATURE):
        return _decode_png_rgba(data)
    # SVG (or other): synthesize a simple opaque alpha mask PNG, then decode.
    return _decode_png_rgba(_simple_svg_alpha_mask_png(data))


def _decode_png_rgba(data: bytes) -> np.ndarray:
    array = np.frombuffer(data, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    if decoded is None:
        raise PersistenceError("PNG bytes could not be decoded", "invalid_request")
    return _ensure_rgba(decoded)


def _ensure_rgba(image: np.ndarray) -> np.ndarray:
    """Normalize OpenCV BGRA/BGR/gray decode output to HxWx4 RGBA uint8."""
    if image.ndim == 2:
        rgb = cv2.cvtColor(image, cv2.COLOR_GRAY2RGB)
        alpha = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        return np.dstack([rgb, alpha])
    if image.ndim == 3 and image.shape[2] == 3:
        rgb = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        alpha = np.full(rgb.shape[:2], 255, dtype=np.uint8)
        return np.dstack([rgb, alpha])
    if image.ndim == 3 and image.shape[2] == 4:
        # OpenCV PNG decode is BGRA; measure_optical expects RGBA.
        return cv2.cvtColor(image, cv2.COLOR_BGRA2RGBA)
    raise PersistenceError(f"unsupported image shape {image.shape}", "invalid_request")


def _compose_contact_sheet_png(stop_pngs: Sequence[bytes]) -> bytes:
    """Lay out stop PNGs left-to-right on a shared height (top-aligned)."""
    if len(stop_pngs) == 0:
        raise PersistenceError("contact sheet requires at least one PNG stop", "invalid_request")
    images = [_decode_png_rgba(png) for png in stop_pngs]
    max_height = max(img.shape[0] for img in images)
    total_width = sum(img.shape[1] for img in images)
    sheet = np.zeros((max_height, total_width, 4), dtype=np.uint8)
    offset_x = 0
    for img in images:
        height, width = img.shape[:2]
        sheet[0:height, offset_x : offset_x + width] = img
        offset_x += width
    bgra = cv2.cvtColor(sheet, cv2.COLOR_RGBA2BGRA)
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise PersistenceError("failed to encode contact-sheet PNG", "render_failed")
    return encoded.tobytes()


def _simple_svg_alpha_mask_png(_svg_bytes: bytes) -> bytes:
    """Local stand-in raster when the render callback returns SVG instead of PNG.

    Produces a solid opaque square alpha mask. Real SVG→PNG belongs to the
    design.render worker; studies should prefer PNG from ``render``.
    """
    bgra = np.zeros((_SVG_MASK_SIZE, _SVG_MASK_SIZE, 4), dtype=np.uint8)
    bgra[:, :, 3] = 255
    ok, encoded = cv2.imencode(".png", bgra)
    if not ok:
        raise PersistenceError("failed to encode SVG alpha-mask PNG", "render_failed")
    return encoded.tobytes()
