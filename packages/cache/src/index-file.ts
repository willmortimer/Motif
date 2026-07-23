import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const CACHE_INDEX_VERSION = 1 as const;

export interface CacheIndexEntry {
  hash: string;
  /** Path relative to the cache root, e.g. `objects/ab/abcd…`. */
  path: string;
  createdAt: string;
  meta: Record<string, unknown>;
}

export interface CacheIndex {
  version: typeof CACHE_INDEX_VERSION;
  entries: Record<string, CacheIndexEntry>;
}

export function emptyIndex(): CacheIndex {
  return { version: CACHE_INDEX_VERSION, entries: {} };
}

export function indexPath(cacheRoot: string): string {
  return path.join(cacheRoot, "index.json");
}

/**
 * Read `.motif/cache/index.json`, or return an empty index if missing.
 */
export async function readIndex(cacheRoot: string): Promise<CacheIndex> {
  const filePath = indexPath(cacheRoot);
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    return normalizeIndex(parsed);
  } catch (error) {
    if (isNotFound(error)) {
      return emptyIndex();
    }
    throw error;
  }
}

/**
 * Atomically write the cache index (temp file + rename).
 */
export async function writeIndex(
  cacheRoot: string,
  index: CacheIndex,
): Promise<void> {
  await mkdir(cacheRoot, { recursive: true });
  const filePath = indexPath(cacheRoot);
  const tempPath = `${filePath}.${process.pid}.tmp`;
  const payload = `${JSON.stringify(index, null, 2)}\n`;
  await writeFile(tempPath, payload, "utf8");
  await rename(tempPath, filePath);
}

function normalizeIndex(value: unknown): CacheIndex {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Cache index must be a JSON object");
  }

  const record = value as Record<string, unknown>;
  const version = record.version;
  if (version !== CACHE_INDEX_VERSION) {
    throw new Error(
      `Unsupported cache index version: ${String(version)} (expected ${CACHE_INDEX_VERSION})`,
    );
  }

  const entriesRaw = record.entries;
  if (
    entriesRaw === null ||
    typeof entriesRaw !== "object" ||
    Array.isArray(entriesRaw)
  ) {
    throw new Error("Cache index.entries must be an object");
  }

  const entries: Record<string, CacheIndexEntry> = {};
  for (const [key, entry] of Object.entries(
    entriesRaw as Record<string, unknown>,
  )) {
    entries[key] = normalizeEntry(entry, key);
  }

  return { version: CACHE_INDEX_VERSION, entries };
}

function normalizeEntry(value: unknown, key: string): CacheIndexEntry {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Cache index entry for "${key}" must be an object`);
  }
  const record = value as Record<string, unknown>;
  const hash = record.hash;
  const entryPath = record.path;
  const createdAt = record.createdAt;
  const meta = record.meta;

  if (typeof hash !== "string" || hash.length === 0) {
    throw new Error(`Cache index entry "${key}" is missing hash`);
  }
  if (typeof entryPath !== "string" || entryPath.length === 0) {
    throw new Error(`Cache index entry "${key}" is missing path`);
  }
  if (typeof createdAt !== "string" || createdAt.length === 0) {
    throw new Error(`Cache index entry "${key}" is missing createdAt`);
  }
  if (meta === null || typeof meta !== "object" || Array.isArray(meta)) {
    throw new Error(`Cache index entry "${key}" meta must be an object`);
  }

  return {
    hash,
    path: entryPath,
    createdAt,
    meta: meta as Record<string, unknown>,
  };
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "ENOENT"
  );
}
