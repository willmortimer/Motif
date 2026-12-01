import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  canonicalJson,
  revisionHash,
  sha256Hex,
  type RevisionHashInput,
} from "@motif/contracts";
import { hashContent } from "@motif/core";
import type { LoadedDesign, MotifProject } from "@motif/project";

export function dependencyDigestForResolvedArgs(
  resolvedArgs: Record<string, unknown>,
): string {
  return sha256Hex(canonicalJson(resolvedArgs));
}

export function buildRevisionHashInput(parts: {
  projectId: string;
  designId: string;
  variantId: string;
  sourceDigest: string;
  resolvedArgs: Record<string, unknown>;
  renderProfileId: string;
}): RevisionHashInput {
  return {
    schemaVersion: 1,
    projectId: parts.projectId,
    designId: parts.designId,
    variantId: parts.variantId,
    sourceDigest: parts.sourceDigest,
    dependencyDigest: dependencyDigestForResolvedArgs(parts.resolvedArgs),
    resolvedArgs: parts.resolvedArgs,
    renderProfileId: parts.renderProfileId,
  };
}

export function revisionHashForRender(parts: {
  projectId: string;
  designId: string;
  variantId: string;
  sourceDigest: string;
  resolvedArgs: Record<string, unknown>;
  renderProfileId: string;
}): string {
  return revisionHash(buildRevisionHashInput(parts));
}

export async function resolveSourceDigest(
  project: MotifProject,
  design: LoadedDesign,
  fallbackSvg?: string,
): Promise<string> {
  const relative = design.sourcePath.trim();
  if (relative.length > 0) {
    const absolute = path.isAbsolute(relative)
      ? relative
      : path.resolve(project.root, relative);
    try {
      const data = await readFile(absolute);
      return hashContent(data);
    } catch {
      // Fall through to SVG bytes when the source file is absent on disk.
    }
  }
  if (fallbackSvg !== undefined) {
    return hashContent(Buffer.from(fallbackSvg, "utf8"));
  }
  throw new Error(`Unable to resolve source digest for design ${design.id}`);
}