import type {
  ArtboardViewportSpec,
  FitMode,
  ViewBox,
  ViewportTransform,
  ViewportTransformInput,
  WorldRect,
} from "./types.ts";

const DEFAULT_RULER_SIZE = 24;

function viewBoxMin(viewBox: ViewBox): { minX: number; minY: number } {
  return { minX: viewBox[0], minY: viewBox[1] };
}

function worldToContentPx(
  spec: ArtboardViewportSpec,
  worldX: number,
  worldY: number,
): { x: number; y: number } {
  const [minX, minY, vbW, vbH] = spec.viewBox;
  return {
    x: ((worldX - minX) / vbW) * spec.pixelWidth,
    y: ((worldY - minY) / vbH) * spec.pixelHeight,
  };
}

function worldRectToContentPx(
  spec: ArtboardViewportSpec,
  rect: WorldRect,
): WorldRect {
  const topLeft = worldToContentPx(spec, rect.minX, rect.minY);
  const bottomRight = worldToContentPx(
    spec,
    rect.minX + rect.width,
    rect.minY + rect.height,
  );
  return {
    minX: topLeft.x,
    minY: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}

function fittedWorldRect(input: ViewportTransformInput): WorldRect {
  const [minX, minY, width, height] = input.spec.viewBox;
  if (input.fitMode === "ink" && input.inkBounds) {
    return input.inkBounds;
  }
  if (input.fitMode === "selection" && input.selectionBounds) {
    return input.selectionBounds;
  }
  return { minX, minY, width, height };
}

function resolveFitContentPx(
  input: ViewportTransformInput,
): { width: number; height: number; useWorldUnits: boolean } {
  const { spec, fitMode, inkBounds, selectionBounds } = input;
  const [minX, minY, vbW, vbH] = spec.viewBox;

  if (fitMode === "actual-size") {
    return { width: vbW, height: vbH, useWorldUnits: true };
  }

  if (fitMode === "ink" && inkBounds) {
    const px = worldRectToContentPx(spec, inkBounds);
    return { width: px.width, height: px.height, useWorldUnits: false };
  }

  if (fitMode === "selection" && selectionBounds) {
    const px = worldRectToContentPx(spec, selectionBounds);
    return { width: px.width, height: px.height, useWorldUnits: false };
  }

  if (fitMode === "canvas") {
    return {
      width: spec.pixelWidth,
      height: spec.pixelHeight,
      useWorldUnits: false,
    };
  }

  // actual-size handled above; fallback canvas
  void minX;
  void minY;
  return {
    width: spec.pixelWidth,
    height: spec.pixelHeight,
    useWorldUnits: false,
  };
}

/**
 * Compute pan offset, scale, and content size for the current fit mode.
 *
 * World → screen (origin top-left of viewport content area, inside rulers):
 *   screenX = offsetX + panX + worldScale * (worldX - viewBox.minX)
 *   screenY = offsetY + panY + worldScale * (worldY - viewBox.minY)
 *
 * For raster-backed modes, worldScale = baseScale * zoom * (pixelWidth / viewBox.width).
 * For actual-size, worldScale = zoom (1 user unit = 1 CSS pixel).
 */
export function resolveViewportTransform(
  input: ViewportTransformInput,
): ViewportTransform {
  const rulerSize = input.rulerSize ?? DEFAULT_RULER_SIZE;
  const innerWidth = Math.max(0, input.containerWidth - rulerSize);
  const innerHeight = Math.max(0, input.containerHeight - rulerSize);

  const content = resolveFitContentPx(input);
  const baseScale =
    content.width > 0 && content.height > 0
      ? Math.min(innerWidth / content.width, innerHeight / content.height)
      : 1;

  const [,, vbW, vbH] = input.spec.viewBox;
  const pixelsPerUnit = input.spec.pixelWidth / vbW;

  let worldScale: number;
  let contentScreenWidth: number;
  let contentScreenHeight: number;

  if (content.useWorldUnits) {
    worldScale = input.zoom;
    contentScreenWidth = content.width * input.zoom;
    contentScreenHeight = content.height * input.zoom;
  } else {
    const totalScale = baseScale * input.zoom;
    worldScale = totalScale * pixelsPerUnit;
    contentScreenWidth = input.spec.pixelWidth * totalScale;
    contentScreenHeight = input.spec.pixelHeight * totalScale;
  }

  const [minX, minY] = input.spec.viewBox;
  const fitted = fittedWorldRect(input);
  const fittedScreenWidth = worldScale * fitted.width;
  const fittedScreenHeight = worldScale * fitted.height;
  const offsetX =
    rulerSize +
    (innerWidth - fittedScreenWidth) / 2 -
    worldScale * (fitted.minX - minX);
  const offsetY =
    rulerSize +
    (innerHeight - fittedScreenHeight) / 2 -
    worldScale * (fitted.minY - minY);

  return {
    offsetX,
    offsetY,
    worldScale,
    panX: input.panX,
    panY: input.panY,
    contentScreenWidth,
    contentScreenHeight,
    rulerSize,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  transform: ViewportTransform,
  viewBox: ViewBox,
): { x: number; y: number } {
  const minX = viewBox[0];
  const minY = viewBox[1];
  return {
    x: transform.offsetX + transform.panX + transform.worldScale * (worldX - minX),
    y: transform.offsetY + transform.panY + transform.worldScale * (worldY - minY),
  };
}

export function worldRectToScreen(
  rect: WorldRect,
  transform: ViewportTransform,
  viewBox: ViewBox,
): WorldRect {
  const topLeft = worldToScreen(rect.minX, rect.minY, transform, viewBox);
  const bottomRight = worldToScreen(
    rect.minX + rect.width,
    rect.minY + rect.height,
    transform,
    viewBox,
  );
  return {
    minX: topLeft.x,
    minY: topLeft.y,
    width: bottomRight.x - topLeft.x,
    height: bottomRight.y - topLeft.y,
  };
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  transform: ViewportTransform,
  viewBox: ViewBox,
): { x: number; y: number } {
  if (transform.worldScale === 0) {
    return { x: viewBox[0], y: viewBox[1] };
  }
  const minX = viewBox[0];
  const minY = viewBox[1];
  const localX = screenX - transform.offsetX - transform.panX;
  const localY = screenY - transform.offsetY - transform.panY;
  return {
    x: minX + localX / transform.worldScale,
    y: minY + localY / transform.worldScale,
  };
}

export function zoomAtScreenPoint(
  input: ViewportTransformInput,
  screenX: number,
  screenY: number,
  nextZoom: number,
): { panX: number; panY: number } {
  const transform = resolveViewportTransform(input);
  const world = screenToWorld(screenX, screenY, transform, input.spec.viewBox);
  const next: ViewportTransformInput = { ...input, zoom: nextZoom };
  const nextTransform = resolveViewportTransform(next);
  const { minX, minY } = viewBoxMin(input.spec.viewBox);
  return {
    panX:
      screenX -
      nextTransform.offsetX -
      nextTransform.worldScale * (world.x - minX),
    panY:
      screenY -
      nextTransform.offsetY -
      nextTransform.worldScale * (world.y - minY),
  };
}

export function defaultViewBox(
  pixelWidth: number,
  pixelHeight: number,
): ViewBox {
  return [0, 0, pixelWidth, pixelHeight];
}

export function fitModeFromPreview(actualSize: boolean): FitMode {
  return actualSize ? "actual-size" : "canvas";
}