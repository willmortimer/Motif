import {
  useCallback,
  useRef,
  type PointerEvent as ReactPointerEvent,
} from "react";

import { useArtboardViewport } from "../artboard/ArtboardViewportContext.tsx";
import { screenToWorld } from "../artboard/transform.ts";
import { useGalleryViewport } from "../store.ts";
import type { GalleryConstructionNodeBounds } from "../types.ts";
import { snapRadiusValue } from "./parameter-handle-snap.ts";

export interface ConstructionParameterHandleProps {
  readonly parameterKey: string;
  readonly selector: string;
  readonly centerX: number;
  readonly centerY: number;
  readonly bounds: GalleryConstructionNodeBounds;
}

export function ConstructionParameterHandle({
  parameterKey,
  selector,
  centerX,
  centerY,
  bounds,
}: ConstructionParameterHandleProps) {
  const { transform, viewBox, getViewportRoot } = useArtboardViewport();
  const pushArgDraft = useGalleryViewport((state) => state.pushArgDraft);
  const guidesH = useGalleryViewport((state) => state.guidesH);
  const guidesV = useGalleryViewport((state) => state.guidesV);
  const dragRef = useRef<{
    pointerId: number;
    lastRadius: number | null;
  } | null>(null);

  const applyPointerRadius = useCallback(
    (clientX: number, clientY: number) => {
      const root = getViewportRoot();
      if (!root) {
        return;
      }
      const rect = root.getBoundingClientRect();
      const pointerScreenX = clientX - rect.left;
      const pointerScreenY = clientY - rect.top;
      const world = screenToWorld(
        pointerScreenX,
        pointerScreenY,
        transform,
        viewBox,
      );
      const rawRadius = world.x - centerX;
      const radius = snapRadiusValue({
        pointerScreenX,
        pointerScreenY,
        centerX,
        centerY,
        rawRadius,
        bounds,
        guidesH,
        guidesV,
        transform,
        viewBox,
      });
      if (
        dragRef.current?.lastRadius !== null &&
        dragRef.current?.lastRadius === radius
      ) {
        return;
      }
      if (dragRef.current) {
        dragRef.current.lastRadius = radius;
      }
      pushArgDraft(selector, parameterKey, radius);
    },
    [
      bounds,
      centerX,
      centerY,
      getViewportRoot,
      guidesH,
      guidesV,
      parameterKey,
      pushArgDraft,
      selector,
      transform,
      viewBox,
    ],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      dragRef.current = { pointerId: event.pointerId, lastRadius: null };
      event.currentTarget.setPointerCapture(event.pointerId);
      applyPointerRadius(event.clientX, event.clientY);
    },
    [applyPointerRadius],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      event.stopPropagation();
      applyPointerRadius(event.clientX, event.clientY);
    },
    [applyPointerRadius],
  );

  const onPointerUp = useCallback(
    (event: ReactPointerEvent<HTMLButtonElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) {
        return;
      }
      dragRef.current = null;
      event.stopPropagation();
      event.currentTarget.releasePointerCapture(event.pointerId);
    },
    [],
  );

  return (
    <button
      type="button"
      data-testid="parameter-handle"
      data-parameter-handle=""
      data-parameter={parameterKey}
      aria-label={`Adjust ${parameterKey}`}
      className="box-border block h-3 w-3 cursor-ew-resize rounded-full border-2 border-paper bg-accent shadow-md ring-2 ring-accent/40"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}