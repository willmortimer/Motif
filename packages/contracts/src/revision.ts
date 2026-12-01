import { canonicalJson } from "./canonical-json.ts";
import { sha256Hex } from "./sha256-hex.ts";

/**
 * Legacy hash input. `revisionHash` of this object still includes
 * `renderProfileId`. New renders use `designRevisionHash` and
 * `renderIdentityHash` instead.
 */
export type RevisionHashInput = {
  schemaVersion: 1;
  projectId: string;
  designId: string;
  variantId: string;
  sourceDigest: string;
  dependencyDigest: string;
  resolvedArgs: Record<string, unknown>;
  renderProfileId: string;
};

/**
 * Design revision. `dependencyDigest` is the transitive source/asset digest,
 * never a hash of `resolvedArgs`. `resolvedArgs`, seed, time, and frame are
 * separate fields. Render profile content is not included.
 */
export type DesignRevisionHashInput = {
  schemaVersion: 1;
  projectId: string;
  designId: string;
  variantId: string;
  sourceDigest: string;
  dependencyDigest: string;
  assetDigest: string;
  resolvedArgs: Record<string, unknown>;
  seed: number;
  time: number;
  frame: number;
};

export type RenderIdentityProfile = {
  id: string;
  width: number;
  height: number;
  format: string;
  background: string | null;
  renderer: string;
  rendererVersion: string;
  pixelRatio: number;
};

/**
 * Render identity. Hashes the design revision plus the full profile, font
 * file digests, and output parameters. Renaming a profile id without changing
 * this content does not keep an old render valid; changing only the id does
 * change this hash because `id` is part of the profile content.
 */
export type RenderIdentityHashInput = {
  schemaVersion: 1;
  designRevision: string;
  profile: RenderIdentityProfile;
  fontDigests: readonly string[];
  output: Record<string, unknown>;
};

/**
 * Deterministic revision identity: sha256 hex of canonical JSON of the hash input.
 * Does not write files.
 */
export function revisionHash(input: RevisionHashInput): string {
  return sha256Hex(canonicalJson(input));
}

export function designRevisionHash(input: DesignRevisionHashInput): string {
  return sha256Hex(canonicalJson(input));
}

export function renderIdentityHash(input: RenderIdentityHashInput): string {
  return sha256Hex(canonicalJson({ ...input, fontDigests: [...input.fontDigests] }));
}
