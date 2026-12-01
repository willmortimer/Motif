import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

import {
  canonicalJson,
  designRevisionHash,
  renderIdentityHash,
  revisionHash,
  sha256Hex,
  type DesignRevisionHashInput,
  type RenderIdentityHashInput,
  type RenderIdentityProfile,
  type RevisionHashInput,
} from "@motif/contracts";
import { hashContent } from "@motif/core";
import type { LoadedDesign, LoadedVariant, MotifProject } from "@motif/project";

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".js", ".mjs", ".json"] as const;
const FONT_EXTENSIONS = new Set([
  ".ttf",
  ".otf",
  ".woff",
  ".woff2",
  ".eot",
]);

const STATIC_FROM_RE =
  /\b(?:import|export)\s+(?:type\s+)?(?:[^'"\n]*?\s+from\s+|[\w*{}\s,]+\s+from\s+)["']([^"']+)["']/g;
const SIDE_EFFECT_IMPORT_RE = /\bimport\s+["']([^"']+)["']/g;
const EXPORT_STAR_RE = /\bexport\s+\*\s+from\s+["']([^"']+)["']/g;
const STATIC_IMPORT_CALL_RE = /\bimport\s*\(\s*(["'])([^"']+)\1\s*\)/g;
const NON_STATIC_IMPORT_CALL_RE = /\bimport\s*\(\s*(?!["'`])/;
const TEMPLATE_IMPORT_CALL_RE = /\bimport\s*\(\s*`/;
const ASSET_LITERAL_RE =
  /(["'])((?:\.\.?\/|assets\/|fonts\/)[^"']+)\1/g;

export type CacheDisposition = "miss" | "uncacheable";

export type DependencyWalkResult = {
  dependencyDigest: string;
  assetDigest: string;
  fontDigests: string[];
  cache: CacheDisposition;
};

export type DesignRenderIdentityResult = {
  sourceDigest: string;
  dependencyDigest: string;
  assetDigest: string;
  fontDigests: string[];
  seed: number;
  time: number;
  frame: number;
  designRevision: string;
  renderIdentity: string;
  cache: CacheDisposition;
};

export function buildRevisionHashInput(parts: {
  projectId: string;
  designId: string;
  variantId: string;
  sourceDigest: string;
  dependencyDigest: string;
  resolvedArgs: Record<string, unknown>;
  renderProfileId: string;
}): RevisionHashInput {
  return {
    schemaVersion: 1,
    projectId: parts.projectId,
    designId: parts.designId,
    variantId: parts.variantId,
    sourceDigest: parts.sourceDigest,
    dependencyDigest: parts.dependencyDigest,
    resolvedArgs: parts.resolvedArgs,
    renderProfileId: parts.renderProfileId,
  };
}

/** Legacy revision hash that still embeds `renderProfileId`. */
export function revisionHashForRender(parts: {
  projectId: string;
  designId: string;
  variantId: string;
  sourceDigest: string;
  dependencyDigest: string;
  resolvedArgs: Record<string, unknown>;
  renderProfileId: string;
}): string {
  return revisionHash(buildRevisionHashInput(parts));
}

export function emptyDigestList(): string {
  return sha256Hex(canonicalJson([]));
}

export async function projectFingerprintDigest(
  projectRoot: string,
): Promise<string> {
  const root = path.resolve(projectRoot);
  const relatives = new Set<string>();
  const configPath = path.join(root, "motif.config.ts");
  if (await fileExists(configPath)) {
    relatives.add("motif.config.ts");
  }
  for (const relative of await listProjectFiles(root)) {
    if (
      relative.endsWith(".design.ts") ||
      relative.endsWith(".identity.ts")
    ) {
      relatives.add(relative);
    }
  }
  return sha256Hex(canonicalJson([...relatives].sort()));
}

/**
 * Walk static relative imports from the design source.
 *
 * Dynamic `import(` that is not a static string literal, or a relative import
 * that cannot be resolved, sets `cache` to `uncacheable` and replaces
 * `dependencyDigest` with a project fingerprint.
 */
export async function walkDesignDependencies(
  projectRoot: string,
  designSourcePath: string,
): Promise<DependencyWalkResult> {
  const root = path.resolve(projectRoot);
  const entryAbsolute = resolveAgainstRoot(root, designSourcePath);
  if (entryAbsolute === undefined || !(await fileExists(entryAbsolute))) {
    return {
      dependencyDigest: emptyDigestList(),
      assetDigest: emptyDigestList(),
      fontDigests: [],
      cache: "miss",
    };
  }

  const visited = new Set<string>();
  const dependencyAbsolutes = new Set<string>();
  const queue: string[] = [entryAbsolute];
  let uncacheable = false;
  const assetAbsolutes = new Set<string>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined || visited.has(current)) {
      continue;
    }
    visited.add(current);

    let sourceText: string;
    try {
      sourceText = await readFile(current, "utf8");
    } catch {
      uncacheable = true;
      continue;
    }

    if (
      NON_STATIC_IMPORT_CALL_RE.test(sourceText) ||
      TEMPLATE_IMPORT_CALL_RE.test(sourceText)
    ) {
      uncacheable = true;
    }

    const importSpecifiers = collectStaticImportSpecifiers(sourceText);
    for (const specifier of importSpecifiers) {
      if (!isRelativeSpecifier(specifier)) {
        continue;
      }
      const resolved = await resolveRelativeModule(current, specifier);
      if (resolved === undefined) {
        uncacheable = true;
        continue;
      }
      if (!isInsideRoot(root, resolved)) {
        uncacheable = true;
        continue;
      }
      if (resolved !== entryAbsolute) {
        dependencyAbsolutes.add(resolved);
      }
      if (!visited.has(resolved)) {
        queue.push(resolved);
      }
    }

    for (const assetPath of await collectExistingAssetLiterals(
      sourceText,
      current,
      root,
    )) {
      assetAbsolutes.add(assetPath);
    }
  }

  // Sources plus referenced asset file bytes. `assetDigest` separately records
  // the sorted asset paths that exist under the project root.
  const dependencyDigest = uncacheable
    ? await projectFingerprintDigest(root)
    : await digestPathSet(root, [
        ...dependencyAbsolutes,
        ...assetAbsolutes,
      ]);

  const assetDigest = digestSortedRelativePaths(root, [...assetAbsolutes]);

  const fontDigests = await collectFontDigests(root, assetAbsolutes);

  return {
    dependencyDigest,
    assetDigest,
    fontDigests,
    cache: uncacheable ? "uncacheable" : "miss",
  };
}

export async function resolveSourceDigest(
  project: MotifProject,
  design: LoadedDesign,
  fallbackSvg?: string,
): Promise<string> {
  const relative = design.sourcePath.trim();
  if (relative.length > 0) {
    const absolute = path.isAbsolute(relative)
      ? relative
      : path.resolve(project.root, relative);
    try {
      const data = await readFile(absolute);
      return hashContent(data);
    } catch {
      // Fall through to SVG bytes when the source file is absent on disk.
    }
  }
  if (fallbackSvg !== undefined) {
    return hashContent(Buffer.from(fallbackSvg, "utf8"));
  }
  throw new Error(`Unable to resolve source digest for design ${design.id}`);
}

export function variantTimingFields(variant: LoadedVariant): {
  seed: number;
  time: number;
  frame: number;
} {
  return {
    seed: variant.seed ?? 0,
    time: variant.time ?? 0,
    frame: variant.frame ?? 0,
  };
}

export function buildDesignRevisionHashInput(parts: {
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
}): DesignRevisionHashInput {
  return {
    schemaVersion: 1,
    projectId: parts.projectId,
    designId: parts.designId,
    variantId: parts.variantId,
    sourceDigest: parts.sourceDigest,
    dependencyDigest: parts.dependencyDigest,
    assetDigest: parts.assetDigest,
    resolvedArgs: parts.resolvedArgs,
    seed: parts.seed,
    time: parts.time,
    frame: parts.frame,
  };
}

export function designRevisionHashForRender(
  parts: Parameters<typeof buildDesignRevisionHashInput>[0],
): string {
  return designRevisionHash(buildDesignRevisionHashInput(parts));
}

export function buildRenderIdentityHashInput(parts: {
  designRevision: string;
  profile: RenderIdentityProfile;
  fontDigests?: readonly string[];
  output?: Record<string, unknown>;
}): RenderIdentityHashInput {
  return {
    schemaVersion: 1,
    designRevision: parts.designRevision,
    profile: parts.profile,
    fontDigests: parts.fontDigests ?? [],
    output: parts.output ?? {},
  };
}

export function renderIdentityHashForRender(
  parts: Parameters<typeof buildRenderIdentityHashInput>[0],
): string {
  return renderIdentityHash(buildRenderIdentityHashInput(parts));
}

export async function resolveDesignRenderIdentities(input: {
  project: MotifProject;
  design: LoadedDesign;
  variant: LoadedVariant;
  projectId: string;
  resolvedArgs: Record<string, unknown>;
  profile: RenderIdentityProfile;
  output?: Record<string, unknown>;
  fallbackSvg?: string;
}): Promise<DesignRenderIdentityResult> {
  const sourceDigest = await resolveSourceDigest(
    input.project,
    input.design,
    input.fallbackSvg,
  );
  const walk = await walkDesignDependencies(
    input.project.root,
    input.design.sourcePath,
  );
  const timing = variantTimingFields(input.variant);
  const designRevision = designRevisionHashForRender({
    projectId: input.projectId,
    designId: input.design.id,
    variantId: input.variant.id,
    sourceDigest,
    dependencyDigest: walk.dependencyDigest,
    assetDigest: walk.assetDigest,
    resolvedArgs: input.resolvedArgs,
    ...timing,
  });
  const renderIdentity = renderIdentityHashForRender({
    designRevision,
    profile: input.profile,
    fontDigests: walk.fontDigests,
    output: input.output ?? { format: input.profile.format },
  });
  return {
    sourceDigest,
    dependencyDigest: walk.dependencyDigest,
    assetDigest: walk.assetDigest,
    fontDigests: walk.fontDigests,
    ...timing,
    designRevision,
    renderIdentity,
    cache: walk.cache,
  };
}

function collectStaticImportSpecifiers(sourceText: string): string[] {
  const found = new Set<string>();
  for (const match of sourceText.matchAll(STATIC_FROM_RE)) {
    const specifier = match[1];
    if (specifier !== undefined) {
      found.add(specifier);
    }
  }
  for (const match of sourceText.matchAll(SIDE_EFFECT_IMPORT_RE)) {
    const specifier = match[1];
    if (specifier !== undefined) {
      found.add(specifier);
    }
  }
  for (const match of sourceText.matchAll(EXPORT_STAR_RE)) {
    const specifier = match[1];
    if (specifier !== undefined) {
      found.add(specifier);
    }
  }
  for (const match of sourceText.matchAll(STATIC_IMPORT_CALL_RE)) {
    const specifier = match[2];
    if (specifier !== undefined) {
      found.add(specifier);
    }
  }
  return [...found];
}

async function collectExistingAssetLiterals(
  sourceText: string,
  fromFile: string,
  projectRoot: string,
): Promise<string[]> {
  const assets: string[] = [];
  for (const match of sourceText.matchAll(ASSET_LITERAL_RE)) {
    const literal = match[2];
    if (literal === undefined) {
      continue;
    }
    if (looksLikeSourceModule(literal)) {
      continue;
    }
    const absolute = literal.startsWith(".")
      ? path.resolve(path.dirname(fromFile), literal)
      : path.resolve(projectRoot, literal);
    if (!isInsideRoot(projectRoot, absolute)) {
      continue;
    }
    if (!(await fileExists(absolute))) {
      continue;
    }
    assets.push(absolute);
  }
  return assets;
}

function looksLikeSourceModule(literal: string): boolean {
  const ext = path.extname(literal).toLowerCase();
  return (
    ext === ".ts" ||
    ext === ".tsx" ||
    ext === ".js" ||
    ext === ".mjs" ||
    ext === ".cjs" ||
    ext === ".json"
  );
}

async function resolveRelativeModule(
  fromFile: string,
  specifier: string,
): Promise<string | undefined> {
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates: string[] = [];
  if (path.extname(base).length > 0) {
    candidates.push(base);
  } else {
    for (const ext of SOURCE_EXTENSIONS) {
      candidates.push(`${base}${ext}`);
    }
    for (const ext of SOURCE_EXTENSIONS) {
      candidates.push(path.join(base, `index${ext}`));
    }
  }
  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

async function digestPathSet(
  projectRoot: string,
  absolutes: Iterable<string>,
): Promise<string> {
  const entries: Array<{ path: string; digest: string }> = [];
  for (const absolute of absolutes) {
    if (!(await fileExists(absolute))) {
      continue;
    }
    const relative = toPosixRelative(projectRoot, absolute);
    const data = await readFile(absolute);
    entries.push({ path: relative, digest: hashContent(data) });
  }
  entries.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
  return sha256Hex(canonicalJson(entries));
}

function digestSortedRelativePaths(
  projectRoot: string,
  absolutes: readonly string[],
): string {
  const relatives = absolutes
    .map((absolute) => toPosixRelative(projectRoot, absolute))
    .sort();
  return sha256Hex(canonicalJson(relatives));
}

async function collectFontDigests(
  projectRoot: string,
  assetAbsolutes: Iterable<string>,
): Promise<string[]> {
  const digests: Array<{ path: string; digest: string }> = [];
  for (const absolute of assetAbsolutes) {
    const ext = path.extname(absolute).toLowerCase();
    if (!FONT_EXTENSIONS.has(ext)) {
      continue;
    }
    if (!(await fileExists(absolute))) {
      continue;
    }
    const relative = toPosixRelative(projectRoot, absolute);
    const data = await readFile(absolute);
    digests.push({ path: relative, digest: hashContent(data) });
  }
  digests.sort((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
  return digests.map((entry) => entry.digest);
}

async function listProjectFiles(projectRoot: string): Promise<string[]> {
  const files: string[] = [];
  async function walk(directory: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".motif") {
        continue;
      }
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(absolute);
        continue;
      }
      if (entry.isFile()) {
        files.push(toPosixRelative(projectRoot, absolute));
      }
    }
  }
  await walk(projectRoot);
  return files;
}

function resolveAgainstRoot(
  projectRoot: string,
  designSourcePath: string,
): string | undefined {
  const trimmed = designSourcePath.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return path.isAbsolute(trimmed)
    ? trimmed
    : path.resolve(projectRoot, trimmed);
}

function isRelativeSpecifier(specifier: string): boolean {
  return specifier.startsWith("./") || specifier.startsWith("../");
}

function isInsideRoot(projectRoot: string, absolute: string): boolean {
  const root = path.resolve(projectRoot);
  const resolved = path.resolve(absolute);
  return resolved === root || resolved.startsWith(`${root}${path.sep}`);
}

function toPosixRelative(projectRoot: string, absolute: string): string {
  return path.relative(projectRoot, absolute).split(path.sep).join("/");
}

async function fileExists(absolute: string): Promise<boolean> {
  try {
    await access(absolute);
    return true;
  } catch {
    return false;
  }
}
