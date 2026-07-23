import { escapeXml, markGroup, readSvgSize, svgDocument } from "./svg-utils.ts";

export interface ContactSheetCell {
  id: string;
  label?: string;
  svg: string;
}

export interface ContactSheetBoardInput {
  title: string;
  designId: string;
  cells: readonly ContactSheetCell[];
  columns?: number;
  cellSize?: number;
  gap?: number;
  padding?: number;
}

/**
 * Compose a variant contact sheet as SVG.
 */
export function composeContactSheetBoard(input: ContactSheetBoardInput): string {
  const cells = input.cells;
  if (cells.length === 0) {
    return svgDocument(
      640,
      200,
      `  <text x="32" y="100" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" fill="#71717a">No variants for ${escapeXml(input.designId)}</text>`,
    );
  }

  const gap = input.gap ?? 24;
  const padding = input.padding ?? 48;
  const headerHeight = 96;
  const labelHeight = 28;

  const sampleSize = readSvgSize(cells[0]!.svg);
  const nativeMax = Math.max(sampleSize.width, sampleSize.height);
  const cellSize = input.cellSize ?? Math.min(160, Math.max(64, nativeMax));
  const columns = input.columns ?? Math.min(4, Math.max(1, cells.length));
  const rows = Math.ceil(cells.length / columns);

  const width =
    padding * 2 + columns * cellSize + (columns - 1) * gap + 8;
  const height =
    padding +
    headerHeight +
    rows * (cellSize + labelHeight) +
    (rows - 1) * gap +
    padding;

  const parts: string[] = [];
  parts.push(
    `<text x="${padding}" y="52" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" font-weight="600" fill="#111111">${escapeXml(input.title)}</text>`,
  );
  parts.push(
    `<text x="${padding}" y="80" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" fill="#666666">${escapeXml(input.designId)} · ${cells.length} variant${cells.length === 1 ? "" : "s"}</text>`,
  );

  cells.forEach((cell, index) => {
    const col = index % columns;
    const row = Math.floor(index / columns);
    const x = padding + col * (cellSize + gap);
    const y = padding + headerHeight + row * (cellSize + labelHeight + gap);

    parts.push(
      `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="12" fill="#f4f4f5" stroke="#e4e4e7"/>`,
    );
    const inset = Math.round(cellSize * 0.12);
    parts.push(
      markGroup(cell.svg, {
        x: x + inset,
        y: y + inset,
        size: cellSize - inset * 2,
      }),
    );
    const label = cell.label ?? cell.id;
    parts.push(
      `<text x="${x}" y="${y + cellSize + 20}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12" fill="#52525b">${escapeXml(label)}</text>`,
    );
  });

  return svgDocument(width, height, parts.map((p) => `  ${p}`).join("\n"));
}
