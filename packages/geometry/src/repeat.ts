import { rotate, translate } from "./transforms.js";
import type { GeometryPath, Point } from "./types.js";

/**
 * Radial copies of `path` around `center`.
 *
 * **Semantics:** `count` is the total number of copies **including the original**,
 * placed at equal angles `360/count` degrees (e.g. `count: 4` → angles 0°, 90°,
 * 180°, 270°). Copy `i` gets id `` `${path.id}#${i}` ``.
 */
export function repeatRadial(opts: {
  path: GeometryPath;
  center: Point;
  count: number;
}): GeometryPath[] {
  const { path, center } = opts;
  const count = Math.max(0, Math.floor(opts.count));
  if (count === 0) return [];
  const step = 360 / count;
  const out: GeometryPath[] = [];
  for (let i = 0; i < count; i++) {
    const rotated = rotate(path, step * i, center);
    out.push({ ...rotated, id: `${path.id}#${i}` });
  }
  return out;
}

/**
 * Grid of translated copies. Cell `(col, row)` is offset by
 * `(col * gapX, row * gapY)` from the original; id `` `${path.id}#${col}x${row}` ``.
 * `columns` × `rows` total copies (includes the original at 0,0).
 */
export function repeatGrid(opts: {
  path: GeometryPath;
  columns: number;
  rows: number;
  gapX: number;
  gapY: number;
}): GeometryPath[] {
  const { path, gapX, gapY } = opts;
  const columns = Math.max(0, Math.floor(opts.columns));
  const rows = Math.max(0, Math.floor(opts.rows));
  const out: GeometryPath[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const moved = translate(path, col * gapX, row * gapY);
      out.push({ ...moved, id: `${path.id}#${col}x${row}` });
    }
  }
  return out;
}
