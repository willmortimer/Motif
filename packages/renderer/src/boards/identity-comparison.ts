import { escapeXml, markGroup, svgDocument } from "./svg-utils.ts";

export interface IdentityComparisonPanel {
  designId: string;
  title: string;
  variantId?: string;
  svg: string;
}

export interface IdentityComparisonBoardInput {
  title?: string;
  panels: readonly IdentityComparisonPanel[];
  panelSize?: number;
}

const BOARD_HEIGHT = 640;

/**
 * Compose an N-up identity comparison board as SVG.
 */
export function composeIdentityComparisonBoard(
  input: IdentityComparisonBoardInput,
): string {
  const panels = input.panels;
  if (panels.length === 0) {
    throw new Error("identity-comparison requires at least one panel");
  }

  const panelSize = input.panelSize ?? 280;
  const padding = 48;
  const gap = 40;
  const headerHeight = 88;
  const footerHeight = 48;
  const width =
    padding * 2 + panels.length * panelSize + (panels.length - 1) * gap;
  const height = BOARD_HEIGHT;

  const parts: string[] = [];
  const title = input.title ?? "Identity comparison";
  parts.push(
    `<text x="${padding}" y="52" font-family="ui-sans-serif, system-ui, sans-serif" font-size="28" font-weight="600" fill="#111111">${escapeXml(title)}</text>`,
  );
  parts.push(
    `<text x="${padding}" y="80" font-family="ui-sans-serif, system-ui, sans-serif" font-size="14" fill="#666666">${panels.length}-up comparison</text>`,
  );

  panels.forEach((panel, index) => {
    const x = padding + index * (panelSize + gap);
    const y = padding + headerHeight;

    parts.push(
      `<rect x="${x}" y="${y}" width="${panelSize}" height="${panelSize}" rx="16" fill="#f4f4f5" stroke="#e4e4e7"/>`,
    );
    const inset = 36;
    parts.push(
      markGroup(panel.svg, {
        x: x + inset,
        y: y + inset,
        size: panelSize - inset * 2,
      }),
    );
    parts.push(
      `<text x="${x}" y="${y + panelSize + 28}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600" fill="#18181b">${escapeXml(panel.title)}</text>`,
    );
    const subtitle =
      panel.variantId !== undefined
        ? `${panel.designId}/${panel.variantId}`
        : panel.designId;
    parts.push(
      `<text x="${x}" y="${y + panelSize + footerHeight}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="12" fill="#71717a">${escapeXml(subtitle)}</text>`,
    );
  });

  return svgDocument(width, height, parts.map((p) => `  ${p}`).join("\n"));
}
