import type { ReactNode } from "react";

import { worldToScreen } from "./transform.ts";
import type { ViewBox, ViewportTransform } from "./types.ts";

export interface ArtboardAnchorProps {
  worldX: number;
  worldY: number;
  transform: ViewportTransform;
  viewBox: ViewBox;
  children?: ReactNode;
  className?: string;
  interactive?: boolean;
}

export function ArtboardAnchor({
  worldX,
  worldY,
  transform,
  viewBox,
  children,
  className,
  interactive = false,
}: ArtboardAnchorProps) {
  const screen = worldToScreen(worldX, worldY, transform, viewBox);
  return (
    <div
      className={[
        interactive ? "pointer-events-auto absolute z-40" : "pointer-events-none absolute z-30",
        typeof className === "string" ? className : undefined,
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        left: screen.x,
        top: screen.y,
        transform: "translate(-50%, -50%)",
      }}
    >
      {children}
    </div>
  );
}