import { hashContent } from "@motif/core";

export interface ExportFile {
  /** Path relative to the recipe output directory. */
  relativePath: string;
  data: string | Uint8Array;
  format: string;
  mediaType?: string;
  width?: number;
  height?: number;
}

export interface ProvenanceArtifact {
  path: string;
  format: string;
  hash: string;
  width?: number;
  height?: number;
  bytes: number;
}

export interface ProvenanceManifest {
  motifVersion: string;
  recipe: string;
  designId: string;
  variantId: string;
  createdAt: string;
  sourceHash: string;
  artifacts: ProvenanceArtifact[];
}

export interface RecipeBundle {
  recipe: string;
  files: ExportFile[];
}

export function fileHash(data: string | Uint8Array): string {
  return hashContent(data);
}

export function buildProvenance(options: {
  recipe: string;
  designId: string;
  variantId: string;
  sourceSvg: string;
  files: readonly ExportFile[];
  motifVersion?: string;
  createdAt?: string;
}): ProvenanceManifest {
  return {
    motifVersion: options.motifVersion ?? "0.0.0",
    recipe: options.recipe,
    designId: options.designId,
    variantId: options.variantId,
    createdAt: options.createdAt ?? new Date().toISOString(),
    sourceHash: hashContent(options.sourceSvg),
    artifacts: options.files.map((file) => ({
      path: file.relativePath,
      format: file.format,
      hash: fileHash(file.data),
      bytes:
        typeof file.data === "string"
          ? Buffer.byteLength(file.data, "utf8")
          : file.data.byteLength,
      ...(file.width !== undefined ? { width: file.width } : {}),
      ...(file.height !== undefined ? { height: file.height } : {}),
    })),
  };
}

export function provenanceFile(manifest: ProvenanceManifest): ExportFile {
  const data = `${JSON.stringify(manifest, null, 2)}\n`;
  return {
    relativePath: "provenance.json",
    data,
    format: "json",
    mediaType: "application/json",
  };
}
