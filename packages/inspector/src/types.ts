/** Resolved paint after walking ancestor inheritance. */
export interface ResolvedPaint {
  fill: string;
  stroke: string;
  fillRule: "nonzero" | "evenodd" | "inherit" | string;
  fillOpacity: string;
  strokeOpacity: string;
  /** True when the value came from an ancestor rather than the element itself. */
  inherited: {
    fill: boolean;
    stroke: boolean;
    fillRule: boolean;
  };
}

export interface PaintInspection {
  /** CSS-like path, e.g. `svg > g#mark > path`. */
  path: string;
  tag: string;
  id?: string;
  paint: ResolvedPaint;
}

export interface HoleInspection {
  path: string;
  id?: string;
  kind: "evenodd-subpaths" | "fill-none" | "clip-path";
  detail: string;
}

export interface StructuralInspection {
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  elementCount: number;
  elementCounts: Record<string, number>;
  ids: string[];
  duplicateIds: string[];
  inheritedPaint: PaintInspection[];
  holes: HoleInspection[];
  hasScripts: boolean;
  hasExternalHref: boolean;
}
