import type { Document } from "@xmldom/xmldom";

/**
 * Motif SVG document model types.
 *
 * Serialization attribute order (documented contract for `serializeSvg`):
 * 1. `xmlns`
 * 2. other `xmlns:*` / `xmlns` namespace declarations, lexicographically by name
 * 3. `version`
 * 4. `id`
 * 5. `width`, `height`, `viewBox`, `preserveAspectRatio` (that fixed order)
 * 6. remaining attributes, lexicographically by qualified name
 */

/** Diagnostic severity for SVG parse / sanitize / normalize. */
export type SvgDiagnosticSeverity = "error" | "warning" | "info";

/** Structured diagnostic emitted by SVG document operations. */
export interface SvgDiagnostic {
  severity: SvgDiagnosticSeverity;
  code: string;
  message: string;
  path?: string;
}

/**
 * Parsed SVG document wrapping an `@xmldom/xmldom` Document.
 * The document element is expected to be `svg` in the SVG namespace
 * (or unnamespaced `svg` that will gain the SVG xmlns on serialize).
 */
export interface SvgDocument {
  readonly dom: Document;
}

/** Viewport dimensions resolved from width/height attributes and/or viewBox. */
export interface SvgViewport {
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
}

/** Result of `normalizeSvgDocument` (superset of renderer `NormalizeSvgResult`). */
export interface NormalizeSvgDocumentResult {
  svg: string;
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  hash: string;
  diagnostics: SvgDiagnostic[];
}

/** Compatible shape for replacing `packages/renderer` `normalizeSvg` later. */
export interface NormalizeSvgResult {
  svg: string;
  width: number;
  height: number;
  viewBox?: [number, number, number, number];
  hash: string;
}

/** Sanitization policy. Defaults reject active / external content. */
export interface SvgSanitizePolicy {
  allowScripts: boolean;
  allowExternalRefs: boolean;
  maxElements: number;
}

/** Result of `sanitizeSvg`. */
export interface SanitizeSvgResult {
  svg: string;
  diagnostics: SvgDiagnostic[];
}

/** Element / resource census from `inspectDocument`. */
export interface SvgDocumentInspection {
  /** Total element count (including the root svg). */
  elementCount: number;
  /** Counts keyed by local element name (lowercase). */
  elementCounts: Record<string, number>;
  /** Values of `id` attributes found in the document. */
  resourceIds: string[];
  /** Number of nested `svg` elements (excludes the root). */
  nestedSvgCount: number;
  /** Viewports for the root and each nested svg, in document order. */
  viewports: SvgViewport[];
}

/** Error thrown when a length uses an unsupported unit (% or physical). */
export class SvgUnsupportedUnitError extends Error {
  readonly code = "svg_unsupported_unit" as const;
  readonly unit: string;
  readonly attribute: string;

  constructor(attribute: string, unit: string, message?: string) {
    super(
      message ??
        `Unsupported SVG length unit "${unit}" on ${attribute}; use unitless or px`,
    );
    this.name = "SvgUnsupportedUnitError";
    this.unit = unit;
    this.attribute = attribute;
  }
}

/** Error thrown when the source is not a usable SVG document. */
export class SvgParseError extends Error {
  readonly code = "svg_parse_error" as const;
  readonly diagnostics: SvgDiagnostic[];

  constructor(message: string, diagnostics: SvgDiagnostic[] = []) {
    super(message);
    this.name = "SvgParseError";
    this.diagnostics = diagnostics;
  }
}
