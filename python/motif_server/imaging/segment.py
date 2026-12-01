"""Connected-component segmentation with contours, holes, and distance transform.

Color clustering runs in CIE Lab (OpenCV). Channel values follow prepare_image:
no ICC profile is downloaded; missing profiles use decoded pixels as-is.

Hierarchy uses RETR_TREE so islands nested inside holes keep their parent chain.
Stored contour geometry uses CHAIN_APPROX_NONE (unsmoothed). Near-white paper
borders are recorded as background uncertainty with alternative masks rather
than a single irreversible foreground decision.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

import cv2
import numpy as np

from motif_server.imaging.prepare import PreparedImage

_MIN_AREA = 8
_NEAR_WHITE = 245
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

ContourRole = Literal["outer", "hole", "island"]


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
class ContourRecord:
    """Unsmoothed contour geometry for one component."""

    componentId: str
    role: ContourRole
    points: list[tuple[int, int]]


@dataclass(frozen=True)
class SceneRecord:
    """Full scene: palette, background alternatives, components, and contours."""

    palette: list[dict]
    background: dict
    components: list[ComponentRecord]
    contours: list[ContourRecord]


@dataclass(frozen=True)
class SegmentResult:
    components: list[ComponentRecord]
    label_map: np.ndarray
    region_mask_bgra: np.ndarray
    distance: np.ndarray
    scene: SceneRecord


def segment_prepared(prepared: PreparedImage) -> SegmentResult:
    """Segment a prepared raster into a component hierarchy and region mask."""
    height, width = prepared.height, prepared.width
    label_map = np.zeros((height, width), dtype=np.int32)
    drafts: list[ComponentRecord] = []
    contour_drafts: list[ContourRecord] = []
    background = _build_background(prepared)

    if not np.any(prepared.foreground):
        empty_mask = np.zeros((height, width, 4), dtype=np.uint8)
        empty_distance = np.zeros((height, width), dtype=np.float32)
        scene = SceneRecord(
            palette=[],
            background=background,
            components=[],
            contours=[],
        )
        return SegmentResult([], label_map, empty_mask, empty_distance, scene)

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
            contours=contour_drafts,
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
    palette = _build_palette(prepared, color_labels)
    # Contours keep component ids assigned during drafting (stable with finals).
    scene = SceneRecord(
        palette=palette,
        background=background,
        components=components,
        contours=list(contour_drafts),
    )
    return SegmentResult(components, label_map, region_mask, distance, scene)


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
    contours: list[ContourRecord],
    next_id: int,
) -> int:
    uint8 = class_mask.astype(np.uint8) * 255
    # RETR_TREE: full nesting so islands inside holes keep hole parents.
    # CHAIN_APPROX_NONE: keep unsmoothed contour points for the scene.
    raw_contours, hierarchy = cv2.findContours(
        uint8, cv2.RETR_TREE, cv2.CHAIN_APPROX_NONE
    )
    if hierarchy is None or len(raw_contours) == 0:
        return next_id
    hier = hierarchy[0]
    id_by_contour: dict[int, int] = {}
    depth_by_contour: dict[int, int] = {}
    role_by_contour: dict[int, ContourRole] = {}

    pending: list[tuple[int, ComponentRecord, ContourRole, list[tuple[int, int]]]] = []
    for index, contour in enumerate(raw_contours):
        area = float(cv2.contourArea(contour))
        if area < _MIN_AREA:
            continue
        depth = _contour_depth(hier, index)
        role = _role_for_depth(depth)
        component_id = next_id
        next_id += 1
        id_by_contour[index] = component_id
        depth_by_contour[index] = depth
        role_by_contour[index] = role

        hole_count = 0
        child = int(hier[index][2])
        while child >= 0:
            # Direct children only (OpenCV next-sibling walk).
            if (
                float(cv2.contourArea(raw_contours[child])) >= _MIN_AREA
                and _role_for_depth(_contour_depth(hier, child)) == "hole"
            ):
                hole_count += 1
            child = int(hier[child][0])

        x, y, w, h = cv2.boundingRect(contour)
        points = _contour_points(contour)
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
                role,
                points,
            )
        )

    # Resolve parents after every kept contour in this color class has an id.
    # Walk up skipped (tiny) ancestors until a kept parent is found.
    for index, record, role, points in pending:
        parent_id = _resolve_parent_id(hier, index, id_by_contour)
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
        contours.append(
            ContourRecord(
                componentId=record.id,
                role=role,
                points=points,
            )
        )

    # Paint label map shallow → deep so islands overwrite hole fills.
    paint_order = sorted(id_by_contour.keys(), key=lambda i: depth_by_contour[i])
    for index in paint_order:
        component_id = id_by_contour[index]
        fill = np.zeros(class_mask.shape, dtype=np.uint8)
        cv2.drawContours(fill, raw_contours, index, 1, thickness=-1)
        label_map[fill > 0] = component_id

    return next_id


def _contour_depth(hier: np.ndarray, index: int) -> int:
    depth = 0
    parent = int(hier[index][3])
    while parent >= 0:
        depth += 1
        parent = int(hier[parent][3])
    return depth


def _role_for_depth(depth: int) -> ContourRole:
    if depth == 0:
        return "outer"
    if depth % 2 == 1:
        return "hole"
    return "island"


def _resolve_parent_id(
    hier: np.ndarray,
    index: int,
    id_by_contour: dict[int, int],
) -> str | None:
    parent_contour = int(hier[index][3])
    while parent_contour >= 0:
        parent_numeric = id_by_contour.get(parent_contour)
        if parent_numeric is not None:
            return f"c{parent_numeric}"
        parent_contour = int(hier[parent_contour][3])
    return None


def _contour_points(contour: np.ndarray) -> list[tuple[int, int]]:
    # OpenCV contours are (N, 1, 2); store plain int tuples.
    squeezed = contour.reshape(-1, 2)
    return [(int(x), int(y)) for x, y in squeezed]


def _build_background(prepared: PreparedImage) -> dict:
    """Describe background model; near-white borders keep alternative masks."""
    if prepared.background_mode == "alpha":
        return {
            "model": "transparent",
            "alternatives": [
                {
                    "id": "alpha_cutout",
                    "description": "Honor embedded alpha as the transparent background",
                }
            ],
        }

    bgr = prepared.bgra[:, :, :3]
    near_white = np.all(bgr.astype(np.int16) >= _NEAR_WHITE, axis=2)
    border_near_white = _border_fraction(near_white) > 0.6

    # Off-white / near-white paper may be background or an opaque fill.
    if prepared.background_mode == "near_white" or border_near_white:
        return {
            "model": "uncertain",
            "alternatives": [
                {
                    "id": "near_white_as_background",
                    "description": "Treat near-white border and surround as paper background",
                },
                {
                    "id": "near_white_as_foreground",
                    "description": "Treat near-white surround as opaque foreground fill",
                },
            ],
        }

    return {
        "model": "opaque",
        "alternatives": [
            {
                "id": "prepared_background",
                "description": "Use the prepared opaque background decision",
            }
        ],
    }


def _border_fraction(mask: np.ndarray) -> float:
    top = mask[0, :]
    bottom = mask[-1, :]
    left = mask[:, 0]
    right = mask[:, -1]
    border = np.concatenate([top, bottom, left, right], axis=0)
    if border.size == 0:
        return 0.0
    return float(np.mean(border))


def _build_palette(prepared: PreparedImage, color_labels: np.ndarray) -> list[dict]:
    palette: list[dict] = []
    bgr = prepared.bgra[:, :, :3]
    for color_idx in sorted({int(v) for v in np.unique(color_labels) if int(v) > 0}):
        region = (color_labels == color_idx) & prepared.foreground
        pixel_count = int(np.count_nonzero(region))
        if pixel_count == 0:
            continue
        mean_bgr = bgr[region].mean(axis=0)
        b, g, r = (int(round(float(v))) for v in mean_bgr)
        palette.append(
            {
                "label": f"color-{color_idx}",
                "bgr": [b, g, r],
                "hex": f"#{r:02x}{g:02x}{b:02x}",
                "pixelCount": pixel_count,
            }
        )
    return palette


def _paint_region_mask(label_map: np.ndarray) -> np.ndarray:
    height, width = label_map.shape
    mask = np.zeros((height, width, 4), dtype=np.uint8)
    for numeric in sorted({int(v) for v in np.unique(label_map) if int(v) > 0}):
        color = _PALETTE_BGRA[(numeric - 1) % len(_PALETTE_BGRA)]
        mask[label_map == numeric] = color
    return mask
