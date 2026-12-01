import type { GalleryConstructionGraph, GalleryConstructionNode } from "../types.ts";

const SHA256_PATTERN = /^[a-f0-9]{64}$/;

export function constructionSha256FromDiagnostics(
  diagnostics: readonly string[] | undefined,
): string | undefined {
  if (!diagnostics) {
    return undefined;
  }
  for (const line of diagnostics) {
    if (!line.startsWith("construction ")) {
      continue;
    }
    const digest = line.slice("construction ".length).trim();
    if (SHA256_PATTERN.test(digest)) {
      return digest;
    }
  }
  return undefined;
}

export function toGalleryConstructionGraph(
  value: unknown,
): GalleryConstructionGraph | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const nodes = value.nodes;
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return undefined;
  }
  const mapped: GalleryConstructionNode[] = [];
  for (const node of nodes) {
    if (!isRecord(node) || typeof node.id !== "string" || node.id.length === 0) {
      continue;
    }
    const label =
      typeof node.label === "string" && node.label.length > 0
        ? node.label
        : typeof node.kind === "string" && node.kind.length > 0
          ? node.kind
          : node.id;
    const bounds = readBounds(node.bounds);
    const parameters = readNumericParameters(node.parameters);
    mapped.push({
      id: node.id,
      label,
      ...(bounds !== undefined ? { bounds } : {}),
      ...(parameters !== undefined && Object.keys(parameters).length > 0
        ? { parameters }
        : {}),
    });
  }
  if (mapped.length === 0) {
    return undefined;
  }
  const relationships = readRelationships(value.relationships);
  return {
    nodes: mapped,
    ...(relationships.length > 0 ? { relationships } : {}),
  };
}

function readNumericParameters(
  value: unknown,
): Record<string, number> | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const out: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "number" && Number.isFinite(entry)) {
      out[key] = entry;
    }
  }
  return out;
}

function readRelationships(value: unknown): readonly string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === "string");
}

function readBounds(
  value: unknown,
): GalleryConstructionNode["bounds"] | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { x, y, width, height } = value;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof width !== "number" ||
    typeof height !== "number"
  ) {
    return undefined;
  }
  return { x, y, width, height };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}