import { canonicalJson } from "./canonical-json.ts";
import { sha256Hex } from "./sha256-hex.ts";

/**
 * Inputs that participate in revisionHash. Excludes revisionHash itself.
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
 * Deterministic revision identity: sha256 hex of canonical JSON of the hash input.
 * Does not write files.
 */
export function revisionHash(input: RevisionHashInput): string {
  return sha256Hex(canonicalJson(input));
}
