export type ViewBox = readonly [
  minX: number,
  minY: number,
  width: number,
  height: number,
];

export type FitMode = "canvas" | "ink" | "selection" | "actual-size";

export interface WorldRect {
  readonly minX: number;
  readonly minY: number;
  readonly width: number;
  readonly height: number;
}

export interface ArtboardViewportSpec {
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  readonly viewBox: ViewBox;
}

export interface ViewportTransformInput {
  readonly spec: ArtboardViewportSpec;
  readonly containerWidth: number;
  readonly containerHeight: number;
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
  readonly fitMode: FitMode;
  readonly rulerSize?: number;
  readonly inkBounds?: WorldRect | undefined;
  readonly selectionBounds?: WorldRect | undefined;
}

export interface ViewportTransform {
  readonly offsetX: number;
  readonly offsetY: number;
  readonly worldScale: number;
  readonly panX: number;
  readonly panY: number;
  readonly contentScreenWidth: number;
  readonly contentScreenHeight: number;
  readonly rulerSize: number;
}