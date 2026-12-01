import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import type { LoadedDesign, MotifProject } from "@motif/project";

import {
  designRevisionHashForRender,
  emptyDigestList,
  executeOperation,
  projectFingerprintDigest,
  renderIdentityHashForRender,
  resolveSourceDigest,
  walkDesignDependencies,
} from "./execute.ts";

const FIXTURE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../fixtures/revision-identity",
);

describe("design and render identity digests", () => {
  it("changes designRevision when a sibling helper changes, and only renderIdentity when profile width changes", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "motif-c0-identity-"));
    try {
      await cp(FIXTURE_ROOT, tempRoot, { recursive: true });
      const designRelative = "designs/mark.design.ts";
      const helperRelative = "designs/helper.ts";
      const project = stubProject(tempRoot);
      const design = stubDesign(designRelative);

      const sourceDigest = await resolveSourceDigest(project, design);
      const walkBefore = await walkDesignDependencies(tempRoot, designRelative);
      expect(walkBefore.cache).toBe("miss");
      expect(walkBefore.dependencyDigest).not.toBe(emptyDigestList());

      const designRevisionBefore = designRevisionHashForRender({
        projectId: "demo",
        designId: "mark",
        variantId: "default",
        sourceDigest,
        dependencyDigest: walkBefore.dependencyDigest,
        assetDigest: walkBefore.assetDigest,
        resolvedArgs: { ink: "#111111" },
        seed: 0,
        time: 0,
        frame: 0,
      });

      const profile = {
        id: "gallery-svg",
        width: 64,
        height: 64,
        format: "svg",
        background: null,
        renderer: "motif-svg",
        rendererVersion: "0.50.0",
        pixelRatio: 1,
      };
      const renderIdentityBefore = renderIdentityHashForRender({
        designRevision: designRevisionBefore,
        profile,
        fontDigests: walkBefore.fontDigests,
        output: { format: "svg" },
      });

      const helperPath = path.join(tempRoot, helperRelative);
      const helperText = await readFile(helperPath, "utf8");
      await writeFile(
        helperPath,
        helperText.replace("#111111", "#222222"),
        "utf8",
      );

      const walkAfterHelper = await walkDesignDependencies(
        tempRoot,
        designRelative,
      );
      const designRevisionAfterHelper = designRevisionHashForRender({
        projectId: "demo",
        designId: "mark",
        variantId: "default",
        sourceDigest,
        dependencyDigest: walkAfterHelper.dependencyDigest,
        assetDigest: walkAfterHelper.assetDigest,
        resolvedArgs: { ink: "#111111" },
        seed: 0,
        time: 0,
        frame: 0,
      });
      expect(designRevisionAfterHelper).not.toBe(designRevisionBefore);

      const renderIdentityWider = renderIdentityHashForRender({
        designRevision: designRevisionBefore,
        profile: { ...profile, width: 128 },
        fontDigests: walkBefore.fontDigests,
        output: { format: "svg" },
      });
      expect(renderIdentityWider).not.toBe(renderIdentityBefore);

      const designRevisionUnchangedByProfile = designRevisionHashForRender({
        projectId: "demo",
        designId: "mark",
        variantId: "default",
        sourceDigest,
        dependencyDigest: walkBefore.dependencyDigest,
        assetDigest: walkBefore.assetDigest,
        resolvedArgs: { ink: "#111111" },
        seed: 0,
        time: 0,
        frame: 0,
      });
      expect(designRevisionUnchangedByProfile).toBe(designRevisionBefore);

      const designRevisionArgs = designRevisionHashForRender({
        projectId: "demo",
        designId: "mark",
        variantId: "default",
        sourceDigest,
        dependencyDigest: walkBefore.dependencyDigest,
        assetDigest: walkBefore.assetDigest,
        resolvedArgs: { ink: "#333333" },
        seed: 0,
        time: 0,
        frame: 0,
      });
      expect(designRevisionArgs).not.toBe(designRevisionBefore);
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("marks dynamic import() as uncacheable and uses a project fingerprint", async () => {
    const tempRoot = await mkdtemp(path.join(os.tmpdir(), "motif-c0-dyn-"));
    try {
      await mkdir(path.join(tempRoot, "designs"), { recursive: true });
      await writeFile(
        path.join(tempRoot, "motif.config.ts"),
        `export default { designs: ["designs/**/*.design.ts"] };\n`,
        "utf8",
      );
      await writeFile(
        path.join(tempRoot, "designs", "dynamic.design.ts"),
        [
          `const mod = "./helper.ts";`,
          `await import(mod);`,
          `export default { id: "dynamic" };`,
          "",
        ].join("\n"),
        "utf8",
      );
      await writeFile(
        path.join(tempRoot, "designs", "other.design.ts"),
        `export default { id: "other" };\n`,
        "utf8",
      );

      const walk = await walkDesignDependencies(
        tempRoot,
        "designs/dynamic.design.ts",
      );
      expect(walk.cache).toBe("uncacheable");
      const fingerprint = await projectFingerprintDigest(tempRoot);
      expect(walk.dependencyDigest).toBe(fingerprint);
      expect(walk.dependencyDigest).not.toBe(emptyDigestList());
    } finally {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });
});

describe("executeOperation", () => {
  it("fails unimplemented operations without listening", async () => {
    for (const operation of [
      "reference.segment",
      "reference.trace",
      "study.generate",
      "geometry.fit",
      "identity.export",
    ]) {
      const result = await executeOperation({ operation });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.code).toBe("not_implemented");
        expect(result.error).toContain(operation);
      }
    }
  });
});

function stubProject(root: string): MotifProject {
  return {
    root,
    configPath: path.join(root, "motif.config.ts"),
    config: {
      designs: ["designs/**/*.design.ts"],
    },
    cacheDir: path.join(root, ".motif/cache"),
    outputDir: path.join(root, ".motif/output"),
    designs: new Map(),
    boards: new Map(),
    identities: new Map(),
  };
}

function stubDesign(sourcePath: string): LoadedDesign {
  return {
    id: "mark",
    title: "Mark",
    sourcePath,
    definition: {
      id: "mark",
      title: "Mark",
      adapter: "svg-string",
      canvas: { width: 64, height: 64 },
      args: {},
      render: () => "",
    },
    variants: [],
    matrices: [],
  };
}
