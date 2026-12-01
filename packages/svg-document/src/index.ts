export type {
  NormalizeSvgDocumentResult,
  NormalizeSvgResult,
  SanitizeSvgResult,
  SvgDiagnostic,
  SvgDiagnosticSeverity,
  SvgDocument,
  SvgDocumentInspection,
  SvgSanitizePolicy,
  SvgViewport,
} from "./types.ts";

export { SvgParseError, SvgUnsupportedUnitError } from "./types.ts";

export { parseSvg, ensureSvgXmlns, inspectDocument } from "./parse.ts";
export { serializeSvg, compareAttributeNames } from "./serialize.ts";
export { normalizeSvgDocument, normalizeSvg, hashSvg } from "./normalize.ts";
export { sanitizeSvg, DEFAULT_POLICY } from "./sanitize.ts";
export {
  parseSvgLength,
  parseViewBox,
  resolveViewport,
  SVG_NS,
} from "./viewport.ts";
