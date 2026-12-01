import { createHash } from "node:crypto";

import type { SvgOptimizeProfile } from "@motif/renderer";

export interface ExportArtifact {
  /** Path relative to the export output directory. */
  relativePath: string;
  format: string;
  mediaType?: string;
  hash: string;
  bytes: number;
  width?: number;
  height?: number;
}

export interface ExportManifest {
  motifVersion: string;
  designId: string;
  variantId?: string;
  recipe?: string;
  profile: SvgOptimizeProfile;
  createdAt: string;
  /** Hash of the input SVG string that was optimized/exported (not a file path). */
  sourceHash: string;
  /** Absolute or project-relative path of the input when known — never written over. */
  sourcePath?: string;
  artifacts: ExportArtifact[];
}

export interface ExportManifestInput {
  designId: string;
  profile: SvgOptimizeProfile;
  sourceSvg: string;
  artifacts: ReadonlyArray<{
    relativePath: string;
    data: string | Uint8Array;
    format: string;
    mediaType?: string;
    width?: number;
    height?: number;
  }>;
  variantId?: string;
  recipe?: string;
  motifVersion?: string;
  createdAt?: string;
  sourcePath?: string;
}

function hashBytes(data: string | Uint8Array): string {
  const buf =
    typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
  return createHash("sha256").update(buf).digest("hex");
}

function byteLength(data: string | Uint8Array): number {
  return typeof data === "string"
    ? Buffer.byteLength(data, "utf8")
    : data.byteLength;
}

/**
 * Build a portable export manifest. Does not touch the filesystem.
 */
export function buildExportManifest(
  input: ExportManifestInput,
): ExportManifest {
  const manifest: ExportManifest = {
    motifVersion: input.motifVersion ?? "0.0.0",
    designId: input.designId,
    profile: input.profile,
    createdAt: input.createdAt ?? new Date().toISOString(),
    sourceHash: hashBytes(input.sourceSvg),
    artifacts: input.artifacts.map((file) => {
      const artifact: ExportArtifact = {
        relativePath: file.relativePath,
        format: file.format,
        hash: hashBytes(file.data),
        bytes: byteLength(file.data),
      };
      if (file.mediaType !== undefined) {
        artifact.mediaType = file.mediaType;
      }
      if (file.width !== undefined) {
        artifact.width = file.width;
      }
      if (file.height !== undefined) {
        artifact.height = file.height;
      }
      return artifact;
    }),
  };
  if (input.variantId !== undefined) {
    manifest.variantId = input.variantId;
  }
  if (input.recipe !== undefined) {
    manifest.recipe = input.recipe;
  }
  if (input.sourcePath !== undefined) {
    manifest.sourcePath = input.sourcePath;
  }
  return manifest;
}
