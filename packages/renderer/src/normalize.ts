import { hashContent } from "@motif/core";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface NormalizeSvgResult {
  svg: string;
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  hash: string;
}

function trimSvg(svg: string): string {
  return svg.trim().replace(/\r\n/g, "\n");
}

function getAttr(svg: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
  const match = svg.match(re);
  if (!match) {
    return undefined;
  }
  return match[1] ?? match[2];
}

function parseLength(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseViewBox(
  value: string | undefined,
): [number, number, number, number] | undefined {
  if (value === undefined) {
    return undefined;
  }
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number.parseFloat(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isFinite(part))) {
    return undefined;
  }
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function ensureXmlns(svg: string): string {
  if (/\bxmlns\s*=/.test(svg)) {
    return svg;
  }
  return svg.replace(/<svg\b/, `<svg xmlns="${SVG_NS}"`);
}

/**
 * Normalize an SVG document for stable dimensions and content hashing.
 */
export function normalizeSvg(svg: string): NormalizeSvgResult {
  const trimmed = trimSvg(svg);
  if (!trimmed.startsWith("<svg")) {
    throw new Error("SVG document must start with <svg");
  }

  const withXmlns = ensureXmlns(trimmed);
  const widthAttr = getAttr(withXmlns, "width");
  const heightAttr = getAttr(withXmlns, "height");
  const viewBox = parseViewBox(getAttr(withXmlns, "viewBox"));

  let width = parseLength(widthAttr);
  let height = parseLength(heightAttr);

  if ((width === undefined || height === undefined) && viewBox !== undefined) {
    width ??= viewBox[2];
    height ??= viewBox[3];
  }

  if (width === undefined || height === undefined) {
    throw new Error("SVG must declare width/height or a viewBox");
  }

  return {
    svg: withXmlns,
    width,
    height,
    ...(viewBox !== undefined ? { viewBox } : {}),
    hash: hashContent(withXmlns),
  };
}
