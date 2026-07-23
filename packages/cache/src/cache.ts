import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { hashContent } from "@motif/core";

import {
  readIndex,
  writeIndex,
  type CacheIndex,
  type CacheIndexEntry,
} from "./index-file.ts";

export interface CacheGetResult {
  key: string;
  hash: string;
  /** Absolute filesystem path to the cached object. */
  absolutePath: string;
  /** Path relative to the cache root. */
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
 * Create a Motif cache rooted at `rootDir` (typically `project.cacheDir` → `.motif/cache`).
 *
 * Layout:
 * ```text
 * <rootDir>/
 * ├── index.json
 * └── objects/<hash[:2]>/<hash>
 * ```
 */
export function createCache(rootDir: string): MotifCache {
  const resolvedRoot = path.resolve(rootDir);

  return {
    rootDir: resolvedRoot,

    async get(key: string): Promise<CacheGetResult | undefined> {
      const index = await readIndex(resolvedRoot);
      const entry = index.entries[key];
      if (!entry) {
        return undefined;
      }

      const absolutePath = path.join(resolvedRoot, entry.path);
      let bytes: Uint8Array;
      try {
        bytes = await readFile(absolutePath);
      } catch (error) {
        if (isNotFound(error)) {
          return undefined;
        }
        throw error;
      }

      return {
        key,
        hash: entry.hash,
        absolutePath,
        path: entry.path,
        bytes,
        createdAt: entry.createdAt,
        meta: entry.meta,
      };
    },

    async set(
      key: string,
      data: string | Uint8Array,
      meta: Record<string, unknown> = {},
    ): Promise<CacheIndexEntry> {
      const bytes =
        typeof data === "string" ? new TextEncoder().encode(data) : data;
      const hash = hashContent(bytes);
      const relativeObjectPath = objectRelativePath(hash);
      const absoluteObjectPath = path.join(resolvedRoot, relativeObjectPath);

      await mkdir(path.dirname(absoluteObjectPath), { recursive: true });
      await writeFile(absoluteObjectPath, bytes);

      const entry: CacheIndexEntry = {
        hash,
        path: relativeObjectPath,
        createdAt: new Date().toISOString(),
        meta,
      };

      const index = await readIndex(resolvedRoot);
      index.entries[key] = entry;
      await writeIndex(resolvedRoot, index);

      return entry;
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
      return readIndex(resolvedRoot);
    },
  };
}

function objectRelativePath(hash: string): string {
  const prefix = hash.slice(0, 2);
  return path.posix.join("objects", prefix, hash);
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "ENOENT"
  );
}
