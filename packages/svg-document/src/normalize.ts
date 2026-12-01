import { createHash } from "node:crypto";

import { parseSvg, ensureSvgXmlns } from "./parse.ts";
import { serializeSvg } from "./serialize.ts";
import { resolveViewport } from "./viewport.ts";
import {
  SvgUnsupportedUnitError,
  type NormalizeSvgDocumentResult,
  type NormalizeSvgResult,
  type SvgDiagnostic,
} from "./types.ts";

/**
 * SHA-256 hex digest of the serialized SVG (stable content hash).
 */
export function hashSvg(svg: string): string {
  return createHash("sha256").update(svg).digest("hex");
}

/**
 * Normalize an SVG document: parse, ensure xmlns, resolve viewport, serialize, hash.
 *
 * Returns diagnostics alongside the compatible render-normalize fields.
 * Throws `SvgUnsupportedUnitError` for `%` / physical units on width/height.
 * Throws if the document is not an svg root or viewport cannot be resolved.
 */
export function normalizeSvgDocument(
  source: string,
): NormalizeSvgDocumentResult {
  const diagnostics: SvgDiagnostic[] = [];
  const trimmed = source.trim().replace(/\r\n/g, "\n");

  if (!trimmed.startsWith("<svg")) {
    const message = "SVG document must start with <svg";
    diagnostics.push({
      severity: "error",
      code: "svg_not_svg_root",
      message,
    });
    throw new Error(message);
  }

  const doc = parseSvg(trimmed);
  ensureSvgXmlns(doc);
  const root = doc.dom.documentElement;
  if (!root) {
    throw new Error("SVG document must start with <svg");
  }

  const viewport = resolveViewport(root, diagnostics);
  const svg = serializeSvg(doc);
  const hash = hashSvg(svg);

  const result: NormalizeSvgDocumentResult = {
    svg,
    width: viewport.width,
    height: viewport.height,
    hash,
    diagnostics,
  };
  if (viewport.viewBox !== undefined) {
    result.viewBox = viewport.viewBox;
  }
  return result;
}

/**
 * Compatible wrapper matching `packages/renderer` `normalizeSvg` result shape.
 *
 * Throws if the document does not start with `<svg` after trim, or if
 * width/height cannot be resolved from attributes or viewBox.
 * Throws `SvgUnsupportedUnitError` for unsupported length units.
 */
export function normalizeSvg(source: string): NormalizeSvgResult {
  try {
    const normalized = normalizeSvgDocument(source);
    const result: NormalizeSvgResult = {
      svg: normalized.svg,
      width: normalized.width,
      height: normalized.height,
      hash: normalized.hash,
    };
    if (normalized.viewBox !== undefined) {
      result.viewBox = normalized.viewBox;
    }
    return result;
  } catch (err) {
    if (err instanceof SvgUnsupportedUnitError) {
      throw err;
    }
    throw err;
  }
}
