"""Connected-component segmentation with contours, holes, and distance transform.

Color clustering runs in CIE Lab (OpenCV). Channel values follow prepare_image:
no ICC profile is downloaded; missing profiles use decoded pixels as-is.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from motif_server.imaging.prepare import PreparedImage

_MIN_AREA = 8
# Diagnostic palette as BGRA (B, G, R, A).
_PALETTE_BGRA = [
    (75, 25, 230, 255),
    (75, 180, 60, 255),
    (25, 225, 255, 255),
    (200, 130, 0, 255),
    (48, 130, 245, 255),
    (180, 30, 145, 255),
    (240, 240, 70, 255),
    (230, 50, 240, 255),
    (60, 245, 210, 255),
    (212, 190, 250, 255),
]


@dataclass(frozen=True)
class ComponentRecord:
    """One region in the segmentation hierarchy."""

    id: str
    bounds: dict[str, int]
    holeCount: int
    colorLabel: str
    parent: str | None
    maxDistance: float

    def as_dict(self) -> dict[str, object]:
        return {
            "id": self.id,
            "bounds": dict(self.bounds),
            "holeCount": self.holeCount,
            "colorLabel": self.colorLabel,
            "parent": self.parent,
            "maxDistance": self.maxDistance,
        }


@dataclass(frozen=True)
class SegmentResult:
    components: list[ComponentRecord]
    label_map: np.ndarray
    region_mask_bgra: np.ndarray
    distance: np.ndarray


def segment_prepared(prepared: PreparedImage) -> SegmentResult:
    """Segment a prepared raster into a component hierarchy and region mask."""
    height, width = prepared.height, prepared.width
    label_map = np.zeros((height, width), dtype=np.int32)
    drafts: list[ComponentRecord] = []
    if not np.any(prepared.foreground):
        empty_mask = np.zeros((height, width, 4), dtype=np.uint8)
        empty_distance = np.zeros((height, width), dtype=np.float32)
        return SegmentResult([], label_map, empty_mask, empty_distance)

    color_labels = _cluster_colors(prepared)
    next_id = 1
    unique_colors = sorted({int(v) for v in np.unique(color_labels) if int(v) > 0})
    for color_idx in unique_colors:
        class_mask = (color_labels == color_idx) & prepared.foreground
        if not np.any(class_mask):
            continue
        next_id = _add_color_components(
            class_mask=class_mask,
            color_label=f"color-{color_idx}",
            label_map=label_map,
            components=drafts,
            next_id=next_id,
        )

    fg_u8 = prepared.foreground.astype(np.uint8)
    distance = cv2.distanceTransform(fg_u8, cv2.DIST_L2, 5)
    components: list[ComponentRecord] = []
    for component in drafts:
        numeric = int(component.id[1:])
        region = label_map == numeric
        if np.any(region):
            max_distance = float(distance[region].max())
        else:
            max_distance = 0.0
        components.append(
            ComponentRecord(
                id=component.id,
                bounds=component.bounds,
                holeCount=component.holeCount,
                colorLabel=component.colorLabel,
                parent=component.parent,
                maxDistance=round(max_distance, 3),
            )
        )
    region_mask = _paint_region_mask(label_map)
    return SegmentResult(components, label_map, region_mask, distance)


def _cluster_colors(prepared: PreparedImage) -> np.ndarray:
    """Assign positive color-class ids to foreground pixels via Lab k-means."""
    height, width = prepared.height, prepared.width
    labels = np.zeros((height, width), dtype=np.int32)
    ys, xs = np.where(prepared.foreground)
    if len(ys) == 0:
        return labels
    samples = prepared.lab[ys, xs].astype(np.float32)
    k = _estimate_k(samples)
    if k <= 1 or len(samples) < k:
        labels[ys, xs] = 1
        return labels
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 40, 0.5)
    _compactness, cluster_ids, _centers = cv2.kmeans(
        samples,
        k,
        None,
        criteria,
        3,
        cv2.KMEANS_PP_CENTERS,
    )
    labels[ys, xs] = cluster_ids.reshape(-1) + 1
    return labels


def _estimate_k(samples: np.ndarray) -> int:
    # Coarse Lab quantization approximates distinct mark inks.
    quantized = np.round(samples / np.array([12.0, 16.0, 16.0], dtype=np.float32))
    packed = (
        (quantized[:, 0].astype(np.int32) * 1_000_000)
        + (quantized[:, 1].astype(np.int32) * 1_000)
        + quantized[:, 2].astype(np.int32)
    )
    unique = np.unique(packed)
    return max(1, min(6, int(len(unique))))


def _add_color_components(
    *,
    class_mask: np.ndarray,
    color_label: str,
    label_map: np.ndarray,
    components: list[ComponentRecord],
    next_id: int,
) -> int:
    uint8 = class_mask.astype(np.uint8) * 255
    # RETR_CCOMP: external contours at hierarchy parent -1; holes are children.
    contours, hierarchy = cv2.findContours(uint8, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    if hierarchy is None or len(contours) == 0:
        return next_id
    hier = hierarchy[0]
    id_by_contour: dict[int, int] = {}

    # Pass 1: allocate ids and count holes for external contours.
    pending: list[tuple[int, ComponentRecord]] = []
    for index, contour in enumerate(contours):
        area = float(cv2.contourArea(contour))
        if area < _MIN_AREA:
            continue
        parent_contour = int(hier[index][3])
        is_hole = parent_contour >= 0
        component_id = next_id
        next_id += 1
        id_by_contour[index] = component_id

        hole_count = 0
        if not is_hole:
            child = int(hier[index][2])
            while child >= 0:
                if float(cv2.contourArea(contours[child])) >= _MIN_AREA:
                    hole_count += 1
                child = int(hier[child][0])

        x, y, w, h = cv2.boundingRect(contour)
        pending.append(
            (
                index,
                ComponentRecord(
                    id=f"c{component_id}",
                    bounds={"x": int(x), "y": int(y), "width": int(w), "height": int(h)},
                    holeCount=hole_count,
                    colorLabel=color_label,
                    parent=None,
                    maxDistance=0.0,
                ),
            )
        )

    # Resolve hole parents after every contour in this color class has an id.
    for index, record in pending:
        parent_contour = int(hier[index][3])
        parent_id: str | None = None
        if parent_contour >= 0:
            parent_numeric = id_by_contour.get(parent_contour)
            if parent_numeric is not None:
                parent_id = f"c{parent_numeric}"
        components.append(
            ComponentRecord(
                id=record.id,
                bounds=record.bounds,
                holeCount=record.holeCount,
                colorLabel=record.colorLabel,
                parent=parent_id,
                maxDistance=record.maxDistance,
            )
        )

    # Pass 2: paint label map — fill externals, then overwrite with hole ids.
    for index, contour in enumerate(contours):
        component_id = id_by_contour.get(index)
        if component_id is None:
            continue
        parent_contour = int(hier[index][3])
        if parent_contour >= 0:
            continue
        fill = np.zeros(class_mask.shape, dtype=np.uint8)
        cv2.drawContours(fill, contours, index, 1, thickness=-1)
        label_map[fill > 0] = component_id
        child = int(hier[index][2])
        while child >= 0:
            hole_id = id_by_contour.get(child)
            if hole_id is not None:
                hole_fill = np.zeros(class_mask.shape, dtype=np.uint8)
                cv2.drawContours(hole_fill, contours, child, 1, thickness=-1)
                label_map[hole_fill > 0] = hole_id
            child = int(hier[child][0])

    return next_id


def _paint_region_mask(label_map: np.ndarray) -> np.ndarray:
    height, width = label_map.shape
    mask = np.zeros((height, width, 4), dtype=np.uint8)
    for numeric in sorted({int(v) for v in np.unique(label_map) if int(v) > 0}):
        color = _PALETTE_BGRA[(numeric - 1) % len(_PALETTE_BGRA)]
        mask[label_map == numeric] = color
    return mask
