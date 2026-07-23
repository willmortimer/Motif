import { escapeXml, markGroup, svgDocument } from "./svg-utils.ts";

export interface AppMockupBoardInput {
  title: string;
  designId: string;
  markSvg: string;
  productName?: string;
}

/**
 * Application mockup board: light + dark chrome with the mark in a nav/hero slot.
 */
export function composeAppMockupBoard(input: AppMockupBoardInput): string {
  const product = input.productName ?? input.title;
  const width = 1200;
  const height = 720;
  const panelW = 540;
  const panelH = 560;
  const leftX = 40;
  const rightX = 620;
  const panelY = 100;

  const lightMark = markGroup(input.markSvg, {
    x: leftX + 28,
    y: panelY + 22,
    size: 36,
  });
  const darkMark = markGroup(input.markSvg, {
    x: rightX + 28,
    y: panelY + 22,
    size: 36,
  });
  const lightHero = markGroup(input.markSvg, {
    x: leftX + 170,
    y: panelY + 180,
    size: 200,
  });
  const darkHero = markGroup(input.markSvg, {
    x: rightX + 170,
    y: panelY + 180,
    size: 200,
  });

  const body = `
  <text x="${width / 2}" y="42" text-anchor="middle" font-family="system-ui,sans-serif" font-size="24" font-weight="600" fill="#e8ecf4">${escapeXml(input.title)} · app mockup</text>
  <text x="${width / 2}" y="66" text-anchor="middle" font-family="ui-monospace,monospace" font-size="12" fill="#9aa3b5">${escapeXml(input.designId)}</text>

  <rect x="${leftX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="16" fill="#f4f6fa" stroke="#d8dbe3"/>
  <rect x="${leftX}" y="${panelY}" width="${panelW}" height="72" rx="16" fill="#ffffff"/>
  <rect x="${leftX}" y="${panelY + 56}" width="${panelW}" height="16" fill="#ffffff"/>
  ${lightMark}
  <text x="${leftX + 78}" y="${panelY + 46}" font-family="system-ui,sans-serif" font-size="18" font-weight="600" fill="#17171a">${escapeXml(product)}</text>
  <text x="${leftX + panelW - 28}" y="${panelY + 46}" text-anchor="end" font-family="system-ui,sans-serif" font-size="13" fill="#5d616b">Sign in</text>
  ${lightHero}
  <text x="${leftX + panelW / 2}" y="${panelY + 430}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="20" fill="#17171a">Light application chrome</text>
  <text x="${leftX + panelW / 2}" y="${panelY + 458}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" fill="#5d616b">Mark in nav + hero</text>

  <rect x="${rightX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="16" fill="#171b24" stroke="#343846"/>
  <rect x="${rightX}" y="${panelY}" width="${panelW}" height="72" rx="16" fill="#1a1d26"/>
  <rect x="${rightX}" y="${panelY + 56}" width="${panelW}" height="16" fill="#1a1d26"/>
  ${darkMark}
  <text x="${rightX + 78}" y="${panelY + 46}" font-family="system-ui,sans-serif" font-size="18" font-weight="600" fill="#e8ecf4">${escapeXml(product)}</text>
  <text x="${rightX + panelW - 28}" y="${panelY + 46}" text-anchor="end" font-family="system-ui,sans-serif" font-size="13" fill="#9aa3b5">Sign in</text>
  ${darkHero}
  <text x="${rightX + panelW / 2}" y="${panelY + 430}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="20" fill="#e8ecf4">Dark application chrome</text>
  <text x="${rightX + panelW / 2}" y="${panelY + 458}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="14" fill="#9aa3b5">Mark in nav + hero</text>
`;

  return svgDocument(width, height, body, "#0e1016");
}
