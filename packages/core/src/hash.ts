import { createHash } from "node:crypto";

/**
 * Portable SHA-256 hex digest for artifact / content reporting.
 */
export function hashContent(data: string | Uint8Array): string {
  const hash = createHash("sha256");
  hash.update(data);
  return hash.digest("hex");
}
