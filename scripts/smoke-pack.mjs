#!/usr/bin/env node
/**
 * Pack Motif workspace packages into tarballs and install them in a fresh
 * directory outside the pnpm workspace to prove installability without publish.
 *
 * Packed packages still declare workspace:* peers; the smoke consumer copies
 * tarballs locally and uses pnpm-workspace.yaml overrides to point every
 * @motif/* dependency at file: tarballs with no workspace: protocol in the lockfile.
 */
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const brandIdentityRoot = resolve(repoRoot, "examples/brand-identity");
const basicFixtureRoot = resolve(repoRoot, "packages/project/fixtures/basic");
const adaptersVectorRoot = resolve(repoRoot, "examples/adapters-vector");

const PACK_FILTERS = [
  { filter: "./packages/motif", tarballBase: "motif" },
  { filter: "@motif/cli", tarballBase: "motif-cli" },
  { filter: "@motif/cache", tarballBase: "motif-cache" },
  { filter: "@motif/core", tarballBase: "motif-core" },
  { filter: "@motif/contracts", tarballBase: "motif-contracts" },
  { filter: "@motif/identity", tarballBase: "motif-identity" },
  { filter: "@motif/geometry", tarballBase: "motif-geometry" },
  { filter: "@motif/svg-document", tarballBase: "motif-svg-document" },
  { filter: "@motif/inspector", tarballBase: "motif-inspector" },
  { filter: "@motif/project", tarballBase: "motif-project" },
  { filter: "@motif/renderer", tarballBase: "motif-renderer" },
  { filter: "@motif/adapter-canvas", tarballBase: "motif-adapter-canvas" },
  { filter: "@motif/ui", tarballBase: "motif-ui" },
  { filter: "@motif/adapter-svg", tarballBase: "motif-adapter-svg" },
  { filter: "@motif/adapter-paper", tarballBase: "motif-adapter-paper" },
  { filter: "@motif/adapter-svgjs", tarballBase: "motif-adapter-svgjs" },
  { filter: "@motif/adapter-satori", tarballBase: "motif-adapter-satori" },
  { filter: "@motif/vite-plugin", tarballBase: "motif-vite-plugin" },
  { filter: "@motif/gallery", tarballBase: "motif-gallery" },
  { filter: "@motif/mcp", tarballBase: "motif-mcp" },
];

const PACK_DEST = join(tmpdir(), "motif-packs");
const SMOKE_DIR = join(tmpdir(), "motif-tarball-smoke");
const PACK_VERSION = "0.0.0";

function log(message) {
  process.stderr.write(`${message}\n`);
}

function run(command, args, options = {}) {
  log(`$ ${command} ${args.join(" ")}`);
  return execFileSync(command, args, {
    cwd: repoRoot,
    stdio: "inherit",
    ...options,
  });
}

function runCapture(command, args, options = {}) {
  log(`$ ${command} ${args.join(" ")}`);
  return execFileSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  }).trim();
}

function runMotifJson(args, options = {}) {
  const stdout = runCapture("pnpm", ["exec", "motif", ...args], {
    cwd: SMOKE_DIR,
    ...options,
  });
  return JSON.parse(stdout);
}

function tarballFilename(tarballBase) {
  return `${tarballBase}-${PACK_VERSION}.tgz`;
}

async function packPackages() {
  await rm(PACK_DEST, { recursive: true, force: true });
  await mkdir(PACK_DEST, { recursive: true });

  const tarballs = [];

  for (const { filter, tarballBase } of PACK_FILTERS) {
    const output = runCapture("pnpm", [
      "--filter",
      filter,
      "pack",
      "--pack-destination",
      PACK_DEST,
    ]);
    const tarball = output.split("\n").at(-1)?.trim();
    if (!tarball) {
      throw new Error(`pnpm pack for ${filter} did not print a tarball path`);
    }
    tarballs.push({ filter, tarballBase, tarball: resolve(tarball) });
    log(`packed ${filter} -> ${tarball}`);
  }

  return tarballs;
}

async function copyTarballsToSmokeDir(tarballs) {
  const localTarballs = [];

  for (const entry of tarballs) {
    const filename = tarballFilename(entry.tarballBase);
    const dest = join(SMOKE_DIR, filename);
    await copyFile(entry.tarball, dest);
    localTarballs.push({
      ...entry,
      filename,
      fileSpec: `file:./${filename}`,
    });
    log(`copied ${basename(entry.tarball)} -> ${dest}`);
  }

  return localTarballs;
}

async function writeSmokeConsumer(tarballs) {
  await rm(SMOKE_DIR, { recursive: true, force: true });
  await mkdir(SMOKE_DIR, { recursive: true });

  const localTarballs = await copyTarballsToSmokeDir(tarballs);

  const motifEntry =
    localTarballs.find((entry) => entry.tarballBase === "motif") ??
    (() => {
      throw new Error("motif tarball missing from pack output");
    })();

  const overrides = Object.fromEntries(
    localTarballs
      .filter((entry) => entry.tarballBase !== "motif")
      .map(({ filter, fileSpec }) => [filter, fileSpec]),
  );

  const packageJson = {
    name: "motif-tarball-smoke",
    private: true,
    type: "module",
    dependencies: {
      motif: motifEntry.fileSpec,
      "@motif/mcp":
        localTarballs.find((entry) => entry.tarballBase === "motif-mcp")
          ?.fileSpec ??
        (() => {
          throw new Error("@motif/mcp tarball missing from pack output");
        })(),
    },
  };

  await writeFile(
    join(SMOKE_DIR, "package.json"),
    `${JSON.stringify(packageJson, null, 2)}\n`,
  );

  await writeFile(
    join(SMOKE_DIR, "pnpm-workspace.yaml"),
    [
      "packages: []",
      "allowBuilds:",
      "  esbuild: true",
      "  canvas: true",
      "overrides:",
      ...Object.entries(overrides).map(
        ([name, spec]) => `  ${JSON.stringify(name)}: ${JSON.stringify(spec)}`,
      ),
      "",
    ].join("\n"),
  );

  run("pnpm", ["install"], { cwd: SMOKE_DIR });
}

async function assertNoWorkspaceProtocol() {
  const lockfilePath = join(SMOKE_DIR, "pnpm-lock.yaml");
  const lockfile = await readFile(lockfilePath, "utf8");
  if (lockfile.includes("workspace:")) {
    throw new Error(
      "pnpm-lock.yaml still contains workspace: protocol after install",
    );
  }

  log("smoke ok: lockfile has no workspace: protocol");
}

async function assertDoctorWorks() {
  const result = runMotifJson(["doctor", "--json", "--root", brandIdentityRoot]);

  if (!result.ok) {
    throw new Error(`motif doctor returned ok=false: ${JSON.stringify(result)}`);
  }

  if (!result.configFound) {
    throw new Error("motif doctor did not find motif.config.ts");
  }

  if (result.designsCount === 0) {
    throw new Error("motif doctor reported zero designs");
  }

  if (!Array.isArray(result.adapters) || result.adapters.length === 0) {
    throw new Error("motif doctor returned no adapters");
  }

  log(
    `smoke ok: doctor (${result.designsCount} designs, ${result.adapters.length} adapters)`,
  );
}

async function assertListWorks() {
  const result = runMotifJson(["list", "--json", "--root", brandIdentityRoot]);

  if (!result.ok) {
    throw new Error(`motif list returned ok=false: ${JSON.stringify(result)}`);
  }

  const designIds = result.designs.map((design) => design.id);
  if (designIds.length === 0) {
    throw new Error("motif list returned no designs");
  }

  for (const expectedId of ["tilde-home-directory", "tilde-home-signal"]) {
    if (!designIds.includes(expectedId)) {
      throw new Error(
        `expected design ${expectedId} in list output, got: ${designIds.join(", ")}`,
      );
    }
  }

  log(
    `smoke ok: ${designIds.length} designs (${designIds.join(", ")}) from packed tarballs`,
  );
}

async function assertRenderWorks() {
  const result = runMotifJson([
    "render",
    "tilde-home-signal/mint",
    "--format",
    "svg",
    "--json",
    "--root",
    brandIdentityRoot,
  ]);

  if (!result.ok) {
    throw new Error(`motif render returned ok=false: ${JSON.stringify(result)}`);
  }

  if (result.designId !== "tilde-home-signal") {
    throw new Error(
      `expected designId tilde-home-signal, got: ${result.designId}`,
    );
  }

  if (result.variantId !== "mint") {
    throw new Error(`expected variantId mint, got: ${result.variantId}`);
  }

  if (!/^(hit|miss)$/.test(result.cache ?? "")) {
    throw new Error(
      `expected cache hit|miss on render result, got: ${result.cache}`,
    );
  }

  log(
    `smoke ok: rendered ${result.designId}/${result.variantId} cache=${result.cache} (${result.artifacts?.length ?? 0} artifact(s))`,
  );
}

async function assertDiffWorks() {
  const result = runMotifJson([
    "diff",
    "hello/Primary",
    "hello/muted",
    "--mode",
    "bounds",
    "--json",
    "--root",
    basicFixtureRoot,
  ]);

  if (!result.ok) {
    throw new Error(`motif diff returned ok=false: ${JSON.stringify(result)}`);
  }

  if (result.mode !== "bounds") {
    throw new Error(`expected mode bounds, got: ${result.mode}`);
  }

  if (result.left?.selector !== "hello/Primary") {
    throw new Error(`expected left selector hello/Primary, got: ${result.left?.selector}`);
  }

  if (result.right?.selector !== "hello/muted") {
    throw new Error(`expected right selector hello/muted, got: ${result.right?.selector}`);
  }

  log(
    `smoke ok: diff bounds different=${result.different} (${result.left.selector} vs ${result.right.selector})`,
  );
}

async function assertAdapterRenderWorks() {
  const result = runMotifJson([
    "render",
    "paper-mark/Default",
    "--format",
    "svg",
    "--json",
    "--root",
    adaptersVectorRoot,
  ]);

  if (!result.ok) {
    throw new Error(
      `motif render (adapter-paper) returned ok=false: ${JSON.stringify(result)}`,
    );
  }

  if (result.designId !== "paper-mark") {
    throw new Error(`expected designId paper-mark, got: ${result.designId}`);
  }

  if (result.variantId !== "Default") {
    throw new Error(`expected variantId Default, got: ${result.variantId}`);
  }

  if (!/^(hit|miss)$/.test(result.cache ?? "")) {
    throw new Error(
      `expected cache hit|miss on adapter render, got: ${result.cache}`,
    );
  }

  log(
    `smoke ok: adapter render ${result.designId}/${result.variantId} cache=${result.cache}`,
  );
}

async function assertMcpPacked() {
  const pkgPath = join(SMOKE_DIR, "node_modules", "@motif", "mcp", "package.json");
  const pkg = JSON.parse(await readFile(pkgPath, "utf8"));
  if (pkg.name !== "@motif/mcp") {
    throw new Error(`expected packed @motif/mcp, got ${pkg.name}`);
  }
  const sdkSpec = pkg.dependencies?.["@modelcontextprotocol/sdk"];
  if (typeof sdkSpec !== "string" || !sdkSpec.includes("1.")) {
    throw new Error(
      `@motif/mcp must stay on MCP SDK 1.x, got ${String(sdkSpec)}`,
    );
  }
  log("smoke ok: @motif/mcp packed and installed");
}

async function main() {
  log(`pack destination: ${PACK_DEST}`);
  log(`smoke consumer: ${SMOKE_DIR}`);
  log(`brand-identity root: ${brandIdentityRoot}`);
  log(`basic fixture root: ${basicFixtureRoot}`);
  log(`adapters-vector root: ${adaptersVectorRoot}`);

  const tarballs = await packPackages();
  const names = await readdir(PACK_DEST);
  log(`tarballs: ${names.sort().join(", ")}`);

  await writeSmokeConsumer(tarballs);
  await assertNoWorkspaceProtocol();
  await assertDoctorWorks();
  await assertListWorks();
  await assertRenderWorks();
  await assertDiffWorks();
  await assertAdapterRenderWorks();
  await assertMcpPacked();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
