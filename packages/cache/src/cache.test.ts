import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  createCache,
  makeRenderCacheKey,
  readIndex,
  writeIndex,
  type RenderCacheKeyInput,
} from "./index.ts";

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

async function tempCacheRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "motif-cache-"));
  tempDirs.push(dir);
  return dir;
}

function baseKeyInput(
  overrides: Partial<RenderCacheKeyInput> = {},
): RenderCacheKeyInput {
  return {
    sourceContent: "<svg xmlns='http://www.w3.org/2000/svg'></svg>",
    adapterId: "svg-string",
    resolvedArgs: { color: "#ff0000" },
    seed: 0,
    time: 0,
    frame: 0,
    canvas: { width: 100, height: 100, pixelRatio: 1 },
    packageVersions: "@motif/core@0.0.0;@motif/renderer@0.0.0",
    format: "svg",
    ...overrides,
  };
}

describe("makeRenderCacheKey", () => {
  it("is stable for identical inputs", () => {
    const a = makeRenderCacheKey(baseKeyInput());
    const b = makeRenderCacheKey(baseKeyInput());
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(a).toBe(b);
  });

  it("changes when resolved args change", () => {
    const a = makeRenderCacheKey(baseKeyInput());
    const b = makeRenderCacheKey(
      baseKeyInput({ resolvedArgs: { color: "#00ff00" } }),
    );
    expect(a).not.toBe(b);
  });

  it("changes when format, seed, or canvas change", () => {
    const base = makeRenderCacheKey(baseKeyInput());
    expect(makeRenderCacheKey(baseKeyInput({ format: "png" }))).not.toBe(base);
    expect(makeRenderCacheKey(baseKeyInput({ seed: 7 }))).not.toBe(base);
    expect(
      makeRenderCacheKey(
        baseKeyInput({ canvas: { width: 200, height: 100, pixelRatio: 1 } }),
      ),
    ).not.toBe(base);
  });

  it("supports path+mtime source identity", async () => {
    const root = await tempCacheRoot();
    const sourcePath = path.join(root, "mark.design.ts");
    await writeFile(sourcePath, "export const x = 1\n", "utf8");
    const mtimeMs = (await stat(sourcePath)).mtimeMs;

    const base = baseKeyInput();
    const { sourceContent: _ignored, ...withoutContent } = base;
    const key = makeRenderCacheKey({
      ...withoutContent,
      sourcePath,
      sourceMtimeMs: mtimeMs,
    });
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(
      makeRenderCacheKey({
        ...withoutContent,
        sourcePath,
        sourceMtimeMs: mtimeMs + 1,
      }),
    ).not.toBe(key);
  });
});

describe("createCache set/get", () => {
  it("round-trips bytes through objects/ and index.json", async () => {
    const root = await tempCacheRoot();
    const cache = createCache(root);
    const key = makeRenderCacheKey(baseKeyInput());
    const payload = "<svg id='cached'/>";

    const entry = await cache.set(key, payload, { format: "svg" });
    expect(entry.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(entry.path).toBe(`objects/${entry.hash.slice(0, 2)}/${entry.hash}`);

    const absoluteObject = path.join(root, entry.path);
    expect(await readFile(absoluteObject, "utf8")).toBe(payload);

    const hit = await cache.get(key);
    expect(hit).toBeDefined();
    if (!hit) {
      throw new Error("expected cache hit");
    }
    expect(hit.hash).toBe(entry.hash);
    expect(new TextDecoder().decode(hit.bytes)).toBe(payload);
    expect(hit.meta).toEqual({ format: "svg" });

    const index = await readIndex(root);
    expect(index.entries[key]?.hash).toBe(entry.hash);
  });

  it("materializes a hit to a destination path", async () => {
    const root = await tempCacheRoot();
    const cache = createCache(root);
    const key = makeRenderCacheKey(baseKeyInput());
    await cache.set(key, "hello-cache");

    const destination = path.join(root, "out", "Primary.svg");
    expect(await cache.materialize(key, destination)).toBe(true);
    expect(await readFile(destination, "utf8")).toBe("hello-cache");
    expect(await cache.materialize("missing-key", destination)).toBe(false);
  });

  it("readIndex / writeIndex preserve entries", async () => {
    const root = await tempCacheRoot();
    await mkdir(root, { recursive: true });
    await writeIndex(root, {
      version: 1,
      entries: {
        abc: {
          hash: "deadbeef",
          path: "objects/de/deadbeef",
          createdAt: "2026-01-01T00:00:00.000Z",
          meta: { format: "svg" },
        },
      },
    });

    const index = await readIndex(root);
    expect(index.entries.abc?.path).toBe("objects/de/deadbeef");
  });
});
