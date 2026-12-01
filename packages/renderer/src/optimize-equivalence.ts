import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { normalizeSvg } from "@motif/svg-document";

import { motifSvgRender, motifSvgVersion } from "./motif-svg.ts";

export interface OptimizeEquivalenceResult {
  ok: boolean;
  sameViewBox: boolean;
  noScript: boolean;
  noExternalHref: boolean;
  diagnostics: string[];
}

function viewBoxKey(svg: string): string {
  const normalized = normalizeSvg(svg);
  if (normalized.viewBox !== undefined) {
    return normalized.viewBox.join(" ");
  }
  return `0 0 ${normalized.width} ${normalized.height}`;
}

function hasScriptOrHandler(svg: string): boolean {
  return /<script\b/i.test(svg) || /\son[a-zA-Z]+\s*=/.test(svg);
}

function hasExternalHref(svg: string): boolean {
  return /(?:href|xlink:href)\s*=\s*(?:"|')(?:https?:|file:)/i.test(svg);
}

function sha256(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/**
 * Structural safety check after a production SVGO profile.
 * Optimized output must keep the same viewBox semantics and must not introduce
 * scripts or external hrefs.
 */
export function assertProductionOptimizeSafe(
  inputSvg: string,
  optimizedSvg: string,
): OptimizeEquivalenceResult {
  const diagnostics: string[] = [];

  let sameViewBox = false;
  try {
    const inputKey = viewBoxKey(inputSvg);
    const outputKey = viewBoxKey(optimizedSvg);
    sameViewBox = inputKey === outputKey;
    if (!sameViewBox) {
      diagnostics.push(
        `viewBox mismatch: input=${inputKey} optimized=${outputKey}`,
      );
    }
  } catch (error) {
    diagnostics.push(
      `viewBox compare failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const noScript = !hasScriptOrHandler(optimizedSvg);
  if (!noScript) {
    diagnostics.push("optimized SVG still contains script or event handlers");
  }

  const noExternalHref = !hasExternalHref(optimizedSvg);
  if (!noExternalHref) {
    diagnostics.push("optimized SVG contains external href");
  }

  return {
    ok: sameViewBox && noScript && noExternalHref,
    sameViewBox,
    noScript,
    noExternalHref,
    diagnostics,
  };
}

/**
 * When motif-svg is available, rasterize input and optimized SVG and compare PNG hashes.
 * Callers should skip rather than fail when the binary is absent.
 */
export function compareOptimizedPixels(
  inputSvg: string,
  optimizedSvg: string,
  size = 64,
): {
  performed: boolean;
  matched?: boolean;
  skippedReason?: string;
  inputHash?: string;
  optimizedHash?: string;
} {
  const version = motifSvgVersion();
  if (!version.available) {
    return {
      performed: false,
      skippedReason: "motif-svg binary not available",
    };
  }

  const dir = mkdtempSync(path.join(tmpdir(), "motif-optimize-"));
  try {
    const inputPath = path.join(dir, "input.svg");
    const optimizedPath = path.join(dir, "optimized.svg");
    const inputPng = path.join(dir, "input.png");
    const optimizedPng = path.join(dir, "optimized.png");
    writeFileSync(inputPath, inputSvg, "utf8");
    writeFileSync(optimizedPath, optimizedSvg, "utf8");

    motifSvgRender(inputPath, size, size, inputPng);
    motifSvgRender(optimizedPath, size, size, optimizedPng);

    const inputHash = sha256(readFileSync(inputPng));
    const optimizedHash = sha256(readFileSync(optimizedPng));
    return {
      performed: true,
      matched: inputHash === optimizedHash,
      inputHash,
      optimizedHash,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
