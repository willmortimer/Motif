export type Canvas2dDrawFn = (
  ctx: CanvasRenderingContext2D,
  size: { width: number; height: number },
) => void;

export function runCanvas2dDraw(
  draw: Canvas2dDrawFn,
  width: number,
  height: number,
  pixelRatio?: number,
): Uint8Array;
