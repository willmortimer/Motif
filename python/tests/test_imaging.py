"""Synthetic reference segmentation tests. No third-party logos."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import pytest

from motif_server.persistence.jsonutil import sha256_hex
from motif_server.persistence.layout import object_absolute_path
from motif_server.references.errors import ReferenceError
from motif_server.references.segment import segment_local_file


def _write_png(path: Path, bgra: np.ndarray) -> None:
    ok, encoded = cv2.imencode(".png", bgra)
    assert ok
    path.write_bytes(encoded.tobytes())


def _monochrome_ring(size: int = 128) -> np.ndarray:
    """Black ring on opaque white — one hole in the center."""
    image = np.full((size, size, 4), 255, dtype=np.uint8)
    center = (size // 2, size // 2)
    cv2.circle(image, center, size // 3, (0, 0, 0, 255), thickness=-1)
    cv2.circle(image, center, size // 6, (255, 255, 255, 255), thickness=-1)
    return image


def _two_color_mark(size: int = 128) -> np.ndarray:
    """Two solid marks (blue and red) on opaque white."""
    image = np.full((size, size, 4), 255, dtype=np.uint8)
    # BGRA: blue block, red block.
    image[24:104, 12:52] = (255, 40, 40, 255)
    image[24:104, 76:116] = (40, 40, 255, 255)
    return image


def _ring_with_island(size: int = 128) -> np.ndarray:
    """Black ring, white hole, black disk island inside the hole."""
    image = np.full((size, size, 4), 255, dtype=np.uint8)
    center = (size // 2, size // 2)
    cv2.circle(image, center, size // 3, (0, 0, 0, 255), thickness=-1)
    cv2.circle(image, center, size // 6, (255, 255, 255, 255), thickness=-1)
    cv2.circle(image, center, size // 12, (0, 0, 0, 255), thickness=-1)
    return image


def _off_white_surround(size: int = 128) -> np.ndarray:
    """Dark mark on an off-white paper-like surround."""
    # BGRA off-white (~250) that prepare treats as near-white.
    image = np.full((size, size, 4), (250, 250, 250, 255), dtype=np.uint8)
    image[40:88, 40:88] = (20, 20, 20, 255)
    return image


def test_monochrome_ring_has_hole_and_mask_artifact(tmp_path: Path) -> None:
    source = tmp_path / "ring.png"
    _write_png(source, _monochrome_ring())
    project = tmp_path / "project"
    project.mkdir()

    result = segment_local_file(project, source, title="ring")

    assert result.reference.width == 128
    assert result.reference.height == 128
    assert result.reference.sha256 == sha256_hex(source.read_bytes())
    assert len(result.components) >= 2
    externals = [c for c in result.components if c.parent is None]
    holes = [c for c in result.components if c.parent is not None]
    assert any(c.holeCount >= 1 for c in externals)
    assert len(holes) >= 1
    assert holes[0].parent in {c.id for c in externals}

    assert result.maskSha256
    assert result.receipt.outputs[0].sha256 == result.maskSha256
    mask_path = object_absolute_path(project, result.maskSha256)
    assert mask_path.is_file()
    assert sha256_hex(mask_path.read_bytes()) == result.maskSha256
    # Receipt must not embed image bytes.
    receipt_json = result.receipt.model_dump_json()
    assert "base64" not in receipt_json.lower()
    assert source.read_bytes().hex() not in receipt_json


def test_two_color_mark_segments_distinct_colors(tmp_path: Path) -> None:
    source = tmp_path / "mark.png"
    _write_png(source, _two_color_mark())
    project = tmp_path / "project"
    project.mkdir()

    result = segment_local_file(project, source, title="two-color")

    assert len(result.components) >= 2
    labels = {c.colorLabel for c in result.components if c.parent is None}
    assert len(labels) >= 2
    assert result.maskSha256
    mask_path = object_absolute_path(project, result.maskSha256)
    assert mask_path.is_file()
    assert sha256_hex(mask_path.read_bytes()) == result.maskSha256
    assert result.receipt.inputs[0].sha256 == result.reference.sha256


def test_missing_reference_path_uses_stable_error_code(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    missing = tmp_path / "does-not-exist.png"
    with pytest.raises(ReferenceError) as caught:
        segment_local_file(project, missing)
    assert caught.value.code == "reference_not_found"


def test_url_reference_path_rejected(tmp_path: Path) -> None:
    project = tmp_path / "project"
    project.mkdir()
    with pytest.raises(ReferenceError) as caught:
        segment_local_file(project, "https://example.com/logo.png")
    assert caught.value.code == "invalid_request"


def test_island_parent_is_hole_and_hole_parent_is_outer(tmp_path: Path) -> None:
    source = tmp_path / "island-ring.png"
    _write_png(source, _ring_with_island())
    project = tmp_path / "project"
    project.mkdir()

    result = segment_local_file(project, source, title="island-ring")

    by_id = {c.id: c for c in result.components}
    contours_by_id = {c.componentId: c for c in result.scene.contours}
    islands = [c for c in result.scene.contours if c.role == "island"]
    holes = [c for c in result.scene.contours if c.role == "hole"]
    outers = [c for c in result.scene.contours if c.role == "outer"]
    assert len(outers) >= 1
    assert len(holes) >= 1
    assert len(islands) >= 1

    island = islands[0]
    island_component = by_id[island.componentId]
    assert island_component.parent is not None
    hole_component = by_id[island_component.parent]
    assert contours_by_id[hole_component.id].role == "hole"
    assert hole_component.parent is not None
    outer_component = by_id[hole_component.parent]
    assert contours_by_id[outer_component.id].role == "outer"
    assert outer_component.parent is None


def test_ring_contours_keep_unsmoothed_points(tmp_path: Path) -> None:
    source = tmp_path / "ring-contours.png"
    _write_png(source, _monochrome_ring())
    project = tmp_path / "project"
    project.mkdir()

    result = segment_local_file(project, source, title="ring-contours")

    ring_contours = [
        c
        for c in result.scene.contours
        if c.role in {"outer", "hole"} and len(c.points) > 4
    ]
    assert len(ring_contours) >= 1
    # CHAIN_APPROX_NONE keeps the full ring path, not a 4-point rectangle.
    assert all(len(c.points) > 4 for c in ring_contours)


def test_off_white_surround_background_uncertain(tmp_path: Path) -> None:
    source = tmp_path / "off-white.png"
    _write_png(source, _off_white_surround())
    project = tmp_path / "project"
    project.mkdir()

    result = segment_local_file(project, source, title="off-white")

    assert result.scene.background["model"] == "uncertain"
    alternatives = result.scene.background["alternatives"]
    assert isinstance(alternatives, list)
    assert len(alternatives) >= 2
