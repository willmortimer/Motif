import { Buffer } from "node:buffer";
import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";

import {
  readIndex as readLegacyIndex,
  type CacheIndex,
  type CacheIndexEntry,
} from "./index-file.ts";
import {
  isUntrackedDynamicImportValue,
  UncacheableRenderError,
} from "./key.ts";
import {
  assertObjectPath,
  callPersistence,
  CacheStoreError,
} from "./python-client.ts";

export interface CacheGetResult {
  key: string;
  hash: string;
  /** Absolute filesystem path to the cached object. */
  absolutePath: string;
  /** Path relative to `<project>/.motif`, e.g. `objects/sha256/ab/<sha256>`. */
  path: string;
  bytes: Uint8Array;
  createdAt: string;
  meta: Record<string, unknown>;
}

export interface MotifCache {
  readonly rootDir: string;
  get(key: string): Promise<CacheGetResult | undefined>;
  set(
    key: string,
    data: string | Uint8Array,
    meta?: Record<string, unknown>,
  ): Promise<CacheIndexEntry>;
  /**
   * Materialize a cached object at `destination` (copy).
   * Returns false when the key is missing.
   */
  materialize(key: string, destination: string): Promise<boolean>;
  readIndex(): Promise<CacheIndex>;
}

/**
 * Create a Motif cache rooted at `rootDir` (typically `<project>/.motif/cache`).
 *
 * Bytes and rows live in the sibling store:
 *
 * ```text
 * <project>/.motif/
 * ├── motif.sqlite
 * └── objects/sha256/<aa>/<sha256>
 * ```
 *
 * This facade spawns `python -m motif_server.persistence`. It does not open
 * SQLite and it does not write `.motif/cache/index.json`. When the Python
 * module cannot be started, `get` returns undefined and `set` resolves
 * without persisting.
 */
export function createCache(rootDir: string): MotifCache {
  const resolvedRoot = path.resolve(rootDir);

  return {
    rootDir: resolvedRoot,

    async get(key: string): Promise<CacheGetResult | undefined> {
      const projectRoot = projectRootFromCacheDir(resolvedRoot);
      const response = await callPersistence("get", { projectRoot, key });
      if (response.kind === "unavailable" || response.body.hit === false) {
        return undefined;
      }
      if (response.body.hit !== true) {
        throw new CacheStoreError("cache get response is missing hit", "protocol");
      }
      const hash = requiredString(response.body.hash, "hash");
      const relativePath = requiredString(response.body.relativePath, "relativePath");
      const createdAt = requiredString(response.body.createdAt, "createdAt");
      const meta = requiredRecord(response.body.meta, "meta");
      const bytesBase64 = requiredString(response.body.bytesBase64, "bytesBase64");
      assertObjectPath(relativePath, hash);
      const bytes = Buffer.from(bytesBase64, "base64");
      if (hashContent(bytes) !== hash) {
        throw new CacheStoreError(
          "cache hit bytes do not match the artifact hash",
          "hash_mismatch",
        );
      }
      return {
        key,
        hash,
        absolutePath: absoluteObjectPath(projectRoot, relativePath),
        path: relativePath,
        bytes,
        createdAt,
        meta,
      };
    },

    async set(
      key: string,
      data: string | Uint8Array,
      meta: Record<string, unknown> = {},
    ): Promise<CacheIndexEntry> {
      if (
        meta.uncacheable === true ||
        isUntrackedDynamicImportValue(meta.untrackedDynamicImports)
      ) {
        throw new UncacheableRenderError();
      }

      const bytes = Buffer.from(typeof data === "string" ? data : data);
      const hash = hashContent(bytes);
      const projectRoot = projectRootFromCacheDir(resolvedRoot);
      const response = await callPersistence("put", {
        projectRoot,
        key,
        bytesBase64: bytes.toString("base64"),
        mediaType: mediaTypeForMeta(meta),
        meta,
        schemaVersion: schemaVersionFromMeta(meta),
        expectedSha256: hash,
      });
      if (response.kind === "unavailable") {
        return {
          hash,
          path: relativeObjectPath(hash),
          createdAt: new Date().toISOString(),
          meta,
        };
      }
      if (response.body.stored === false) {
        throw new UncacheableRenderError();
      }
      const storedHash = requiredString(response.body.hash, "hash");
      const relativePath = requiredString(response.body.relativePath, "relativePath");
      const createdAt = requiredString(response.body.createdAt, "createdAt");
      const storedMeta = requiredRecord(response.body.meta, "meta");
      if (storedHash !== hash) {
        throw new CacheStoreError(
          "store returned a different artifact hash",
          "hash_mismatch",
        );
      }
      assertObjectPath(relativePath, storedHash);
      return {
        hash: storedHash,
        path: relativePath,
        createdAt,
        meta: storedMeta,
      };
    },

    async materialize(key: string, destination: string): Promise<boolean> {
      const hit = await this.get(key);
      if (!hit) {
        return false;
      }
      await mkdir(path.dirname(destination), { recursive: true });
      await copyFile(hit.absolutePath, destination);
      return true;
    },

    readIndex(): Promise<CacheIndex> {
      return readLegacyIndex(resolvedRoot);
    },
  };
}

function projectRootFromCacheDir(cacheDir: string): string {
  const motifDir = path.dirname(path.resolve(cacheDir));
  if (path.basename(motifDir) !== ".motif") {
    throw new CacheStoreError(
      "cache directory must live in <project>/.motif",
      "invalid_cache_dir",
    );
  }
  return path.dirname(motifDir);
}

function relativeObjectPath(hash: string): string {
  return `objects/sha256/${hash.slice(0, 2)}/${hash}`;
}

function absoluteObjectPath(projectRoot: string, relativePath: string): string {
  const motifDir = path.resolve(projectRoot, ".motif");
  const absolutePath = path.resolve(motifDir, relativePath);
  const relativeToMotif = path.relative(motifDir, absolutePath);
  if (relativeToMotif.startsWith("..") || path.isAbsolute(relativeToMotif)) {
    throw new CacheStoreError("artifact path escapes .motif", "invalid_path");
  }
  return absolutePath;
}

function mediaTypeForMeta(meta: Record<string, unknown>): string {
  switch (meta.format) {
    case "svg":
      return "image/svg+xml";
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "jpeg":
    case "jpg":
      return "image/jpeg";
    case "avif":
      return "image/avif";
    default:
      return "application/octet-stream";
  }
}

function schemaVersionFromMeta(meta: Record<string, unknown>): number {
  const value = meta.operationSchemaVersion;
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }
  return 1;
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new CacheStoreError(`cache response is missing ${field}`, "protocol");
  }
  return value;
}

function requiredRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new CacheStoreError(`cache response is missing ${field}`, "protocol");
  }
  return value as Record<string, unknown>;
}
