import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { GuideLine, Ruler, ViewportFrame } from "@motif/ui";

import type { PreviewOptions } from "../types.ts";
import { useGalleryViewport } from "../store.ts";
import {
  ArtboardViewportContext,
  type ArtboardViewportContextValue,
} from "./ArtboardViewportContext.tsx";
import { ArtboardAnchor } from "./ArtboardAnchor.tsx";
import { previewBackgroundStyle, previewSurfaceClass } from "./background.ts";
import { buildRulerTicks } from "./ruler-ticks.ts";
import {
  fitModeFromPreview,
  resolveViewportTransform,
  worldRectToScreen,
  zoomAtScreenPoint,
} from "./transform.ts";
import type { ViewBox, WorldRect } from "./types.ts";

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 64;
const VIEWPORT_MIN_HEIGHT = 320;

export interface ArtboardOverlayAnchor {
  readonly id: string;
  readonly worldX?: number;
  readonly worldY?: number;
  readonly worldRect?: WorldRect;
  readonly dimmed?: boolean;
  /** When true, overlay points accept pointer events (e.g. parameter handles). */
  readonly interactive?: boolean;
  readonly node?: ReactNode;
}

export interface ArtboardViewportProps {
  src: string;
  alt: string;
  pixelWidth: number;
  pixelHeight: number;
  viewBox: ViewBox;
  options: PreviewOptions;
  inkBounds?: WorldRect | undefined;
  selectionBounds?: WorldRect | undefined;
  overlays?: readonly ArtboardOverlayAnchor[];
  /** Semi-transparent layer aligned to the primary image (e.g. compare onion-skin). */
  overlaySrc?: string | undefined;
  overlayOpacity?: number | undefined;
  onLoad?: () => void;
  className?: string;
}

function clampZoom(value: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
}

export function ArtboardViewport({
  src,
  alt,
  pixelWidth,
  pixelHeight,
  viewBox,
  options,
  inkBounds,
  selectionBounds,
  overlays = [],
  overlaySrc,
  overlayOpacity = 0.5,
  onLoad,
  className,
}: ArtboardViewportProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 640, height: VIEWPORT_MIN_HEIGHT });
  const panX = useGalleryViewport((state) => state.panX);
  const panY = useGalleryViewport((state) => state.panY);
  const zoom = useGalleryViewport((state) => state.zoom);
  const fitMode = useGalleryViewport((state) => state.fitMode);
  const guidesH = useGalleryViewport((state) => state.guidesH);
  const guidesV = useGalleryViewport((state) => state.guidesV);
  const setPan = useGalleryViewport((state) => state.setPan);
  const setZoom = useGalleryViewport((state) => state.setZoom);
  const setFitMode = useGalleryViewport((state) => state.setFitMode);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);

  useEffect(() => {
    const element = rootRef.current;
    if (!element) {
      return;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      setSize({
        width: entry.contentRect.width,
        height: Math.max(VIEWPORT_MIN_HEIGHT, entry.contentRect.height),
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const nextFit = fitModeFromPreview(options.actualSize);
    if (fitMode !== nextFit) {
      setFitMode(nextFit);
    }
  }, [options.actualSize, fitMode, setFitMode]);

  const transformInput = useMemo(
    () => ({
      spec: { pixelWidth, pixelHeight, viewBox },
      containerWidth: size.width,
      containerHeight: size.height,
      panX,
      panY,
      zoom,
      fitMode,
      inkBounds,
      selectionBounds,
    }),
    [
      pixelWidth,
      pixelHeight,
      viewBox,
      size.width,
      size.height,
      panX,
      panY,
      zoom,
      fitMode,
      inkBounds,
      selectionBounds,
    ],
  );

  const transform = useMemo(
    () => resolveViewportTransform(transformInput),
    [transformInput],
  );

  const innerWidth = Math.max(0, size.width - transform.rulerSize);
  const innerHeight = Math.max(0, size.height - transform.rulerSize);

  const horizontalTicks = useMemo(
    () =>
      buildRulerTicks(
        "horizontal",
        transform,
        viewBox,
        innerWidth,
        transform.rulerSize,
      ),
    [transform, viewBox, innerWidth],
  );

  const verticalTicks = useMemo(
    () =>
      buildRulerTicks(
        "vertical",
        transform,
        viewBox,
        innerHeight,
        transform.rulerSize,
      ),
    [transform, viewBox, innerHeight],
  );

  const onWheel = useCallback(
    (event: ReactWheelEvent<HTMLDivElement>) => {
      event.preventDefault();
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }
      const screenX = event.clientX - rect.left;
      const screenY = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
      const nextZoom = clampZoom(zoom * factor);
      const nextPan = zoomAtScreenPoint(
        transformInput,
        screenX,
        screenY,
        nextZoom,
      );
      setZoom(nextZoom);
      setPan(nextPan.panX, nextPan.panY);
    },
    [transformInput, zoom, setPan, setZoom],
  );

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      if (event.target instanceof Element && event.target.closest("[data-parameter-handle]")) {
        return;
      }
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        panX,
        panY,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [panX, panY],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      setPan(drag.panX + dx, drag.panY + dy);
    },
    [setPan],
  );

  const onPointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }, []);

  const surfaceStyle = previewBackgroundStyle(options);
  const surfaceClass = previewSurfaceClass(options.background);

  const viewportContext = useMemo((): ArtboardViewportContextValue => ({
    transform,
    viewBox,
    getViewportRoot: () => rootRef.current,
  }), [transform, viewBox]);

  return (
    <ArtboardViewportContext.Provider value={viewportContext}>
    <ViewportFrame
      {...(className !== undefined ? { className } : {})}
      style={{ minHeight: VIEWPORT_MIN_HEIGHT, ...surfaceStyle }}
    >
      <div
        ref={rootRef}
        className={["relative h-full min-h-[320px] w-full", surfaceClass]
          .filter(Boolean)
          .join(" ")}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <Ruler
          orientation="horizontal"
          length={innerWidth}
          thickness={transform.rulerSize}
          ticks={horizontalTicks}
        />
        <Ruler
          orientation="vertical"
          length={innerHeight}
          thickness={transform.rulerSize}
          ticks={verticalTicks}
        />
        <div
          className="absolute z-0 bg-ink-soft/90"
          style={{
            left: 0,
            top: 0,
            width: transform.rulerSize,
            height: transform.rulerSize,
          }}
          aria-hidden
        />
        {guidesH.map((worldY) => {
          const screen = buildGuideScreenY(worldY, transform, viewBox);
          return (
            <GuideLine
              key={`h-${worldY}`}
              orientation="horizontal"
              position={screen}
              length={innerWidth}
              thickness={transform.rulerSize}
            />
          );
        })}
        {guidesV.map((worldX) => {
          const screen = buildGuideScreenX(worldX, transform, viewBox);
          return (
            <GuideLine
              key={`v-${worldX}`}
              orientation="vertical"
              position={screen}
              length={innerHeight}
              thickness={transform.rulerSize}
            />
          );
        })}
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="pointer-events-none absolute z-[1] max-w-none"
          style={{
            left: transform.offsetX + transform.panX,
            top: transform.offsetY + transform.panY,
            width: transform.contentScreenWidth,
            height: transform.contentScreenHeight,
          }}
          onLoad={onLoad}
        />
        {overlaySrc ? (
          <img
            src={overlaySrc}
            alt=""
            aria-hidden
            draggable={false}
            className="pointer-events-none absolute z-[2] max-w-none"
            style={{
              left: transform.offsetX + transform.panX,
              top: transform.offsetY + transform.panY,
              width: transform.contentScreenWidth,
              height: transform.contentScreenHeight,
              opacity: overlayOpacity,
            }}
          />
        ) : null}
        {overlays.map((overlay) => {
          const dimClass = overlay.dimmed ? "opacity-25" : undefined;
          if (overlay.worldRect) {
            const screen = worldRectToScreen(overlay.worldRect, transform, viewBox);
            return (
              <div
                key={overlay.id}
                className={[
                  "pointer-events-none absolute z-30",
                  dimClass,
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{
                  left: screen.minX,
                  top: screen.minY,
                  width: screen.width,
                  height: screen.height,
                }}
              >
                {overlay.node ?? (
                  <span className="box-border block h-full w-full rounded border-2 border-accent bg-accent/10" />
                )}
              </div>
            );
          }
          if (
            typeof overlay.worldX !== "number" ||
            typeof overlay.worldY !== "number"
          ) {
            return null;
          }
          return (
            <ArtboardAnchor
              key={overlay.id}
              worldX={overlay.worldX}
              worldY={overlay.worldY}
              transform={transform}
              viewBox={viewBox}
              interactive={overlay.interactive === true}
              {...(dimClass !== undefined ? { className: dimClass } : {})}
            >
              {overlay.node ?? (
                <span className="block h-2 w-2 rounded-full border border-paper bg-accent" />
              )}
            </ArtboardAnchor>
          );
        })}
      </div>
    </ViewportFrame>
    </ArtboardViewportContext.Provider>
  );
}

function buildGuideScreenY(
  worldY: number,
  transform: ReturnType<typeof resolveViewportTransform>,
  viewBox: ViewBox,
): number {
  const minY = viewBox[1];
  return (
    transform.offsetY +
    transform.panY +
    transform.worldScale * (worldY - minY)
  );
}

function buildGuideScreenX(
  worldX: number,
  transform: ReturnType<typeof resolveViewportTransform>,
  viewBox: ViewBox,
): number {
  const minX = viewBox[0];
  return (
    transform.offsetX +
    transform.panX +
    transform.worldScale * (worldX - minX)
  );
}