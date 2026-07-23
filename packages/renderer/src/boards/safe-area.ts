import { escapeXml, markGroup, svgDocument } from "./svg-utils.ts";

export interface SafeAreaBoardInput {
  title: string;
  designId: string;
  markSvg: string;
  background?: string;
}

/**
 * Preview board: iOS squircle mask + Android adaptive safe zone overlays.
 * Masks are preview-only — not baked into export recipes.
 */
export function composeSafeAreaBoard(input: SafeAreaBoardInput): string {
  const background = input.background ?? "#1a1a1a";
  const cell = 320;
  const gap = 48;
  const width = gap * 3 + cell * 2;
  const height = 120 + cell + 64;

  const iosMark = markGroup(input.markSvg, {
    x: gap + 32,
    y: 100 + 32,
    size: cell - 64,
  });
  const androidMark = markGroup(input.markSvg, {
    x: gap * 2 + cell + 48,
    y: 100 + 48,
    size: cell - 96,
  });

  // Approximate iOS continuous-corner clip via rounded rect overlay cutout visualization.
  const iosOverlay = `
  <defs>
    <clipPath id="ios-squircle">
      <rect x="${gap}" y="100" width="${cell}" height="${cell}" rx="72" ry="72"/>
    </clipPath>
  </defs>
  <rect x="${gap}" y="100" width="${cell}" height="${cell}" fill="${escapeXml(background)}"/>
  <g clip-path="url(#ios-squircle)">${iosMark}</g>
  <rect x="${gap}" y="100" width="${cell}" height="${cell}" rx="72" ry="72" fill="none" stroke="#9fd9cb" stroke-width="3" stroke-dasharray="6 4"/>
  <text x="${gap + cell / 2}" y="92" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" fill="#e8ecf4">iOS mask preview</text>
  <rect x="${gap * 2 + cell}" y="100" width="${cell}" height="${cell}" fill="${escapeXml(background)}"/>
  ${androidMark}
  <rect x="${gap * 2 + cell + 36}" y="136" width="${cell - 72}" height="${cell - 72}" fill="none" stroke="#c48c4e" stroke-width="2" stroke-dasharray="4 4"/>
  <circle cx="${gap * 2 + cell + cell / 2}" cy="${100 + cell / 2}" r="${cell / 2 - 8}" fill="none" stroke="#9aa3b5" stroke-width="2" opacity="0.7"/>
  <text x="${gap * 2 + cell + cell / 2}" y="92" text-anchor="middle" font-family="system-ui,sans-serif" font-size="16" fill="#e8ecf4">Android adaptive safe zone</text>
  <text x="${width / 2}" y="36" text-anchor="middle" font-family="system-ui,sans-serif" font-size="22" font-weight="600" fill="#e8ecf4">${escapeXml(input.title)}</text>
  <text x="${width / 2}" y="58" text-anchor="middle" font-family="ui-monospace,monospace" font-size="12" fill="#9aa3b5">${escapeXml(input.designId)} · preview only</text>
`;

  return svgDocument(width, height, iosOverlay, "#0e1016");
}
