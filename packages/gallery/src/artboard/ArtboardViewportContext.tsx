import { createContext, useContext } from "react";

import type { ViewBox, ViewportTransform } from "./types.ts";

export interface ArtboardViewportContextValue {
  readonly transform: ViewportTransform;
  readonly viewBox: ViewBox;
  readonly getViewportRoot: () => HTMLDivElement | null;
}

export const ArtboardViewportContext =
  createContext<ArtboardViewportContextValue | null>(null);

export function useArtboardViewport(): ArtboardViewportContextValue {
  const value = useContext(ArtboardViewportContext);
  if (!value) {
    throw new Error("useArtboardViewport must be used within ArtboardViewport");
  }
  return value;
}