import { escapeXml, markGroup, svgDocument } from "./svg-utils.ts";

export interface BrandThemeSwatch {
  name: string;
  hex: string;
}

export interface BrandThemeBoardInput {
  title: string;
  designId: string;
  markSvg: string;
  swatches: readonly BrandThemeSwatch[];
  /** Ladder sizes in board pixels (default Tilde-style 124/84/52). */
  ladderSizes?: readonly number[];
  lockupLabel?: string;
}

const DEFAULT_LADDER = [124, 84, 52] as const;
const BOARD_WIDTH = 1200;
const BOARD_HEIGHT = 780;

/**
 * Compose a Tilde-style brand theme concept sheet as SVG.
 */
export function composeBrandThemeBoard(input: BrandThemeBoardInput): string {
  const ladder = input.ladderSizes ?? DEFAULT_LADDER;
  const parts: string[] = [];

  parts.push(
    `<text x="48" y="56" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" font-weight="600" fill="#111111">${escapeXml(input.title)}</text>`,
  );
  parts.push(
    `<text x="48" y="84" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" fill="#666666">${escapeXml(input.designId)} · brand theme</text>`,
  );

  // Mark preview on light field
  const markSize = 280;
  const markX = 48;
  const markY = 120;
  parts.push(
    `<rect x="${markX}" y="${markY}" width="${markSize}" height="${markSize}" rx="16" fill="#f4f4f5" stroke="#e4e4e7"/>`,
  );
  parts.push(
    markGroup(input.markSvg, {
      x: markX + 40,
      y: markY + 40,
      size: markSize - 80,
    }),
  );
  parts.push(
    `<text x="${markX}" y="${markY + markSize + 28}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" fill="#52525b">Mark</text>`,
  );

  // Monochrome on opposite (dark) field
  const monoX = markX + markSize + 40;
  const monoY = markY;
  parts.push(
    `<rect x="${monoX}" y="${monoY}" width="${markSize}" height="${markSize}" rx="16" fill="#18181b"/>`,
  );
  parts.push(
    markGroup(input.markSvg, {
      x: monoX + 40,
      y: monoY + 40,
      size: markSize - 80,
      monochrome: "#fafafa",
    }),
  );
  parts.push(
    `<text x="${monoX}" y="${monoY + markSize + 28}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" fill="#52525b">Monochrome</text>`,
  );

  // Size ladder
  const ladderX = monoX + markSize + 48;
  let ladderCursorY = markY + 24;
  parts.push(
    `<text x="${ladderX}" y="${markY}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" fill="#52525b">Size ladder</text>`,
  );
  for (const size of ladder) {
    parts.push(
      markGroup(input.markSvg, {
        x: ladderX,
        y: ladderCursorY,
        size,
      }),
    );
    parts.push(
      `<text x="${ladderX + size + 16}" y="${ladderCursorY + size / 2 + 5}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#71717a">${size}px</text>`,
    );
    ladderCursorY += size + 28;
  }

  // Named palette swatches
  const swatchY = markY + markSize + 64;
  parts.push(
    `<text x="48" y="${swatchY}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" fill="#52525b">Palette</text>`,
  );
  const swatchSize = 64;
  const swatchGap = 20;
  input.swatches.forEach((swatch, index) => {
    const x = 48 + index * (swatchSize + swatchGap + 72);
    const y = swatchY + 16;
    parts.push(
      `<rect x="${x}" y="${y}" width="${swatchSize}" height="${swatchSize}" rx="8" fill="${escapeXml(swatch.hex)}" stroke="#e4e4e7"/>`,
    );
    parts.push(
      `<text x="${x}" y="${y + swatchSize + 20}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="12" fill="#27272a">${escapeXml(swatch.name)}</text>`,
    );
    parts.push(
      `<text x="${x}" y="${y + swatchSize + 38}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#71717a">${escapeXml(swatch.hex)}</text>`,
    );
  });

  // Lockup area
  const lockupLabel = input.lockupLabel ?? input.title;
  const lockupY = BOARD_HEIGHT - 100;
  parts.push(
    `<text x="48" y="${lockupY}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="13" fill="#52525b">Lockup</text>`,
  );
  parts.push(
    `<rect x="48" y="${lockupY + 12}" width="420" height="56" rx="10" fill="#fafafa" stroke="#e4e4e7"/>`,
  );
  parts.push(
    markGroup(input.markSvg, {
      x: 64,
      y: lockupY + 20,
      size: 40,
    }),
  );
  parts.push(
    `<text x="120" y="${lockupY + 48}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="22" font-weight="600" fill="#111111">${escapeXml(lockupLabel)}</text>`,
  );

  return svgDocument(BOARD_WIDTH, BOARD_HEIGHT, parts.map((p) => `  ${p}`).join("\n"));
}
