import { readSvgSize } from "./boards/svg-utils.ts";

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  code: string;
  severity: ValidationSeverity;
  message: string;
}

export interface ValidatePolicies {
  /** Treat external URL references as errors instead of warnings. */
  strictExternalRefs?: boolean;
  /** Treat embedded raster images as errors instead of warnings. */
  strictRaster?: boolean;
}

export interface ValidateResult {
  ok: boolean;
  issues: ValidationIssue[];
}

export interface ValidateArtifactInput {
  svg: string;
  width?: number;
  height?: number;
}

const EXTERNAL_URL_RE =
  /(?:href|xlink:href)\s*=\s*(?:"|')https?:\/\/[^"']+(?:"|')/i;
const DATA_IMAGE_RE = /data:image\/[^"'\s>]+/i;
const IMAGE_TAG_RE = /<image\b/i;
const VISIBLE_CONTENT_RE =
  /<(path|rect|circle|ellipse|line|polyline|polygon|text|use|image)\b/i;

function hasViewBoxOrDimensions(svg: string): boolean {
  return (
    /\bviewBox\s*=/i.test(svg) ||
    (/\bwidth\s*=/i.test(svg) && /\bheight\s*=/i.test(svg))
  );
}

function isBlankSvg(svg: string): boolean {
  const withoutComments = svg.replace(/<!--[\s\S]*?-->/g, "");
  const withoutDefs = withoutComments.replace(
    /<defs\b[\s\S]*?<\/defs>/gi,
    "",
  );
  return !VISIBLE_CONTENT_RE.test(withoutDefs);
}

/**
 * Validate an SVG document against basic production policies.
 */
export function validateSvg(
  svg: string,
  policies: ValidatePolicies = {},
): ValidateResult {
  const issues: ValidationIssue[] = [];
  const trimmed = svg.trim();

  if (!trimmed.startsWith("<svg")) {
    issues.push({
      code: "INVALID_SVG_ROOT",
      severity: "error",
      message: "SVG document must start with an <svg> element.",
    });
    return { ok: false, issues };
  }

  if (!hasViewBoxOrDimensions(trimmed)) {
    issues.push({
      code: "MISSING_DIMENSIONS",
      severity: "error",
      message: "SVG must declare width and height or a viewBox.",
    });
  }

  let width: number | undefined;
  let height: number | undefined;
  try {
    const size = readSvgSize(trimmed);
    width = size.width;
    height = size.height;
  } catch {
    // readSvgSize errors are covered by MISSING_DIMENSIONS above.
  }

  if (width !== undefined && height !== undefined) {
    if (width <= 0 || height <= 0) {
      issues.push({
        code: "INVALID_DIMENSIONS",
        severity: "error",
        message: `SVG width and height must be greater than zero (got ${width}×${height}).`,
      });
    }
  }

  if (isBlankSvg(trimmed)) {
    issues.push({
      code: "EMPTY_SVG",
      severity: "error",
      message: "SVG contains no visible vector content.",
    });
  }

  if (EXTERNAL_URL_RE.test(trimmed)) {
    issues.push({
      code: "EXTERNAL_REFERENCE",
      severity: policies.strictExternalRefs ? "error" : "warning",
      message: "SVG references an external HTTP/HTTPS resource.",
    });
  }

  if (DATA_IMAGE_RE.test(trimmed) || IMAGE_TAG_RE.test(trimmed)) {
    issues.push({
      code: "EMBEDDED_RASTER",
      severity: policies.strictRaster ? "error" : "warning",
      message: "SVG contains an embedded raster image.",
    });
  }

  const ok = !issues.some((issue) => issue.severity === "error");
  return { ok, issues };
}

/**
 * Validate a rendered artifact, using declared dimensions when present.
 */
export function validateArtifact(
  artifact: ValidateArtifactInput,
  policies: ValidatePolicies = {},
): ValidateResult {
  const result = validateSvg(artifact.svg, policies);

  if (
    artifact.width !== undefined &&
    artifact.height !== undefined &&
    (artifact.width <= 0 || artifact.height <= 0)
  ) {
    result.issues.push({
      code: "INVALID_ARTIFACT_DIMENSIONS",
      severity: "error",
      message: `Artifact dimensions must be greater than zero (got ${artifact.width}×${artifact.height}).`,
    });
    result.ok = false;
  }

  return result;
}
