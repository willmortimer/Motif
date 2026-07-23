/** Shared SVG string helpers for board composers. */

export function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Strip outer <svg>...</svg> wrapper, returning inner markup. */
export function svgInnerContent(svg: string): string {
  const trimmed = svg.trim();
  const openEnd = trimmed.indexOf(">");
  if (openEnd === -1) {
    return "";
  }
  const closeStart = trimmed.lastIndexOf("</svg>");
  if (closeStart === -1 || closeStart <= openEnd) {
    return "";
  }
  return trimmed.slice(openEnd + 1, closeStart).trim();
}

export function readSvgSize(svg: string): { width: number; height: number } {
  const widthMatch = svg.match(/\bwidth\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const heightMatch = svg.match(/\bheight\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const viewBoxMatch = svg.match(/\bviewBox\s*=\s*(?:"([^"]*)"|'([^']*)')/i);

  let width = Number.parseFloat(widthMatch?.[1] ?? widthMatch?.[2] ?? "");
  let height = Number.parseFloat(heightMatch?.[1] ?? heightMatch?.[2] ?? "");

  if ((!Number.isFinite(width) || !Number.isFinite(height)) && viewBoxMatch) {
    const parts = (viewBoxMatch[1] ?? viewBoxMatch[2] ?? "")
      .trim()
      .split(/[\s,]+/)
      .map((part) => Number.parseFloat(part));
    if (parts.length === 4 && parts.every((part) => Number.isFinite(part))) {
      width = parts[2]!;
      height = parts[3]!;
    }
  }

  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    throw new Error("Cannot determine SVG dimensions for board embedding");
  }

  return { width, height };
}

/**
 * Wrap mark SVG as a scaled/translated group inside a board.
 * Source geometry is assumed in its native width×height space.
 */
export function markGroup(
  svg: string,
  options: { x: number; y: number; size: number; monochrome?: string },
): string {
  const { width, height } = readSvgSize(svg);
  const scale = options.size / Math.max(width, height);
  let inner = svgInnerContent(svg);

  if (options.monochrome !== undefined) {
    const color = escapeXml(options.monochrome);
    inner = inner
      .replace(/\bfill\s*=\s*(?:"[^"]*"|'[^']*')/gi, `fill="${color}"`)
      .replace(/\bstroke\s*=\s*(?:"[^"]*"|'[^']*')/gi, `stroke="${color}"`);
  }

  return `<g transform="translate(${options.x} ${options.y}) scale(${scale})">${inner}</g>`;
}

export function svgDocument(
  width: number,
  height: number,
  body: string,
  background: string | "transparent" = "#ffffff",
): string {
  const bg =
    background === "transparent"
      ? ""
      : `  <rect width="${width}" height="${height}" fill="${escapeXml(background)}"/>\n`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
${bg}${body}
</svg>`;
}
