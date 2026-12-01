import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  createCache,
  makeRenderCacheKey,
  readIndex,
  UncacheableRenderError,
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

async function tempProject(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "motif-cache-"));
  tempDirs.push(dir);
  await mkdir(path.join(dir, ".motif", "cache"), { recursive: true });
  return dir;
}

function cacheDir(projectRoot: string): string {
  return path.join(projectRoot, ".motif", "cache");
}

async function expectMissing(filePath: string): Promise<void> {
  try {
    await stat(filePath);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: unknown }).code === "ENOENT"
    ) {
      return;
    }
    throw error;
  }
  throw new Error(`expected ${filePath} to be missing`);
}

async function withInterpreter(
  interpreter: string,
  run: () => Promise<void>,
): Promise<void> {
  const previous = process.env.MOTIF_PYTHON;
  process.env.MOTIF_PYTHON = interpreter;
  try {
    await run();
  } finally {
    if (previous === undefined) {
      delete process.env.MOTIF_PYTHON;
    } else {
      process.env.MOTIF_PYTHON = previous;
    }
  }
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
    const root = await tempProject();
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

  it("includes optional provenance fields when they are provided", () => {
    const base = makeRenderCacheKey(baseKeyInput());
    const extended = baseKeyInput({
      operationSchemaVersion: 1,
      inputArtifactHashes: ["a".repeat(64)],
      transitiveSourceHashes: ["b".repeat(64)],
      references: ["mark"],
      fontHashes: ["c".repeat(64)],
      renderProfile: { id: "preview", format: "svg" },
      rendererVersions: { "motif-svg": "0.0.0" },
      parameters: { density: 1 },
      environmentIdentity: "local",
    });
    const first = makeRenderCacheKey(extended);
    expect(first).toBe(makeRenderCacheKey(extended));
    expect(first).not.toBe(base);
    expect(
      makeRenderCacheKey(
        baseKeyInput({ fontHashes: ["d".repeat(64)] }),
      ),
    ).not.toBe(first);
    expect(
      makeRenderCacheKey(baseKeyInput({ environmentIdentity: "ci" })),
    ).not.toBe(base);
  });

  it("rejects untracked dynamic imports", () => {
    expect(() =>
      makeRenderCacheKey(baseKeyInput({ untrackedDynamicImports: true })),
    ).toThrow(UncacheableRenderError);
    expect(() =>
      makeRenderCacheKey(
        baseKeyInput({ untrackedDynamicImports: ["./dynamic.ts"] }),
      ),
    ).toThrow(/uncacheable/i);
    const tracked = makeRenderCacheKey(
      baseKeyInput({ untrackedDynamicImports: [] }),
    );
    expect(tracked).toMatch(/^[a-f0-9]{64}$/);
    expect(tracked).not.toBe(makeRenderCacheKey(baseKeyInput()));
  });
});

describe("createCache", () => {
  it("does not create index.json when Python cannot be started", async () => {
    const project = await tempProject();
    const root = cacheDir(project);
    await withInterpreter(path.join(project, "missing-python"), async () => {
      const cache = createCache(root);
      const key = makeRenderCacheKey(baseKeyInput());
      const entry = await cache.set(key, "<svg/>", { format: "svg" });
      expect(entry.hash).toMatch(/^[a-f0-9]{64}$/);
      expect(await cache.get(key)).toBeUndefined();
      expect(await cache.materialize(key, path.join(root, "out.svg"))).toBe(
        false,
      );
    });
    await expectMissing(path.join(root, "index.json"));
    await expectMissing(path.join(project, ".motif", "motif.sqlite"));
  });

  it("does not store untracked dynamic imports", async () => {
    const project = await tempProject();
    const root = cacheDir(project);
    const cache = createCache(root);
    await expect(
      cache.set("dynamic", "<svg/>", { untrackedDynamicImports: ["./dyn.ts"] }),
    ).rejects.toBeInstanceOf(UncacheableRenderError);
    await expectMissing(path.join(root, "index.json"));
    await expectMissing(path.join(project, ".motif", "motif.sqlite"));
  });

  it("round-trips through the Python store when the module can start", async () => {
    const project = await tempProject();
    const root = cacheDir(project);
    const cache = createCache(root);
    const key = makeRenderCacheKey(baseKeyInput());
    const payload = "<svg id='cached'/>";
    const entry = await cache.set(key, payload, { format: "svg" });
    expect(entry.hash).toMatch(/^[a-f0-9]{64}$/);
    await expectMissing(path.join(root, "index.json"));

    const hit = await cache.get(key);
    if (hit === undefined) {
      await expectMissing(path.join(project, ".motif", "motif.sqlite"));
      return;
    }

    expect(hit.hash).toBe(entry.hash);
    expect(new TextDecoder().decode(hit.bytes)).toBe(payload);
    expect(hit.meta).toEqual({ format: "svg" });
    expect(entry.path).toBe(
      `objects/sha256/${entry.hash.slice(0, 2)}/${entry.hash}`,
    );
    const objectPath = path.join(project, ".motif", hit.path);
    expect(await readFile(objectPath, "utf8")).toBe(payload);

    const destination = path.join(root, "out", "Primary.svg");
    expect(await cache.materialize(key, destination)).toBe(true);
    expect(await readFile(destination, "utf8")).toBe(payload);
    expect(await cache.materialize("missing-key", destination)).toBe(false);
  });

  it("readIndex parses a legacy index without writing one", async () => {
    const project = await tempProject();
    const root = cacheDir(project);
    await writeFile(
      path.join(root, "index.json"),
      `${JSON.stringify(
        {
          version: 1,
          entries: {
            abc: {
              hash: "deadbeef",
              path: "objects/de/deadbeef",
              createdAt: "2026-01-01T00:00:00.000Z",
              meta: { format: "svg" },
            },
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    const index = await readIndex(root);
    expect(index.entries.abc?.path).toBe("objects/de/deadbeef");
    const cache = createCache(root);
    const again = await cache.readIndex();
    expect(again.entries.abc?.hash).toBe("deadbeef");
  });
});
