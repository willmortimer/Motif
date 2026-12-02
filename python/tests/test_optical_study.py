"""Optical parameter study: publish distinct PNG artifacts per stop."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

from motif_server.optical.study import default_size_stops, run_optical_study
from motif_server.persistence.artifacts import read_object_bytes


def _centered_disk_png(size: int) -> bytes:
    """Opaque centered disk on a transparent square canvas, encoded as PNG."""
    bgra = np.zeros((size, size, 4), dtype=np.uint8)
    center = (size // 2, size // 2)
    radius = max(1, size // 3)
    cv2.circle(bgra, center, radius, (0, 0, 0, 255), thickness=-1)
    ok, encoded = cv2.imencode(".png", bgra)
    assert ok
    return encoded.tobytes()


def test_three_size_stops_publish_distinct_sha256(tmp_path: Path) -> None:
    stops = [16, 32, 64]

    def render(value: object) -> bytes:
        return _centered_disk_png(int(value))

    study = run_optical_study(
        tmp_path,
        design_id="mark",
        parameter="size",
        stops=stops,
        render=render,
    )

    assert study.schemaVersion == 1
    assert study.designId == "mark"
    assert study.parameter == "size"
    assert len(study.stops) == 3

    digests = [stop.artifactSha256 for stop in study.stops]
    assert len(set(digests)) == 3
    assert [stop.value for stop in study.stops] == stops
    for stop in study.stops:
        assert stop.parameter == "size"
        assert len(stop.measurements) >= 1
        names = [m.name for m in stop.measurements]
        assert "ink-centroid" in names


def test_default_size_stops() -> None:
    assert default_size_stops() == [16, 24, 32, 48, 64]


def test_png_stops_publish_contact_sheet(tmp_path: Path) -> None:
    stops = [16, 32, 64]

    def render(value: object) -> bytes:
        return _centered_disk_png(int(value))

    study = run_optical_study(
        tmp_path,
        design_id="mark",
        parameter="size",
        stops=stops,
        render=render,
    )

    assert study.contactSheetArtifactId is not None
    assert study.contactSheetArtifactId not in {
        stop.artifactSha256 for stop in study.stops
    }

    sheet_bytes = read_object_bytes(tmp_path, study.contactSheetArtifactId)
    assert sheet_bytes is not None
    assert sheet_bytes.startswith(b"\x89PNG\r\n\x1a\n")

    array = np.frombuffer(sheet_bytes, dtype=np.uint8)
    decoded = cv2.imdecode(array, cv2.IMREAD_UNCHANGED)
    assert decoded is not None
    assert decoded.shape[1] == sum(stops)
    assert decoded.shape[0] == max(stops)


def test_non_png_stop_skips_contact_sheet(tmp_path: Path) -> None:
    def render(value: object) -> bytes:
        if int(value) == 32:
            return b"<svg xmlns='http://www.w3.org/2000/svg'/>"
        return _centered_disk_png(int(value))

    study = run_optical_study(
        tmp_path,
        design_id="mark",
        parameter="weight",
        stops=[16, 32, 64],
        render=render,
    )

    assert study.contactSheetArtifactId is None
    assert len(study.stops) == 3
