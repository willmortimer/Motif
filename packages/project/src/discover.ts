import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import type { DiscoveryReport, PaletteColor } from "@motif/contracts";
import type { MotifConfig, MotifDiscoveryConfig } from "@motif/core";
import Color from "colorjs.io";
import postcss from "postcss";
import { glob } from "tinyglobby";

const SCHEMA_VERSION = 1 as const;
const DEFAULT_MAX_FILE_BYTES = 2 * 1024 * 1024;
const HARD_IGNORE = [
  "**/node_modules/**",
  "**/target/**",
  "**/.git/**",
  "**/.motif/**",
] as const;

const ASSET_EXTENSIONS = new Set([
  ".svg",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
]);

const SKIPPED_JSON_BASENAMES = new Set([
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "jsconfig.json",
  "composer.json",
  "contents.json",
]);

const OPAQUE_ALPHA = 250;
const MAX_DOMINANT = 12;
const OKLCH_L_STEP = 0.02;
const OKLCH_C_STEP = 0.02;
const OKLCH_H_STEP = 5;

export type DiscoverMode = "all" | "assets" | "tokens";

export interface DiscoverOptions {
  readonly root: string;
  readonly mode?: DiscoverMode;
  /** Walk bounds; overrides `config.discovery` when both are set. */
  readonly discovery?: MotifDiscoveryConfig;
  /** Optional Motif config — `discovery` is read when `discovery` is omitted. */
  readonly config?: Pick<MotifConfig, "discovery"> | MotifConfig;
}

/**
 * Read-only host inventory. Never writes identity files or adopts a palette.
 */
export async function discoverInventory(
  options: DiscoverOptions,
): Promise<DiscoveryReport> {
  const projectRoot = path.resolve(options.root);
  const mode = options.mode ?? "all";
  const discovery = resolveDiscoveryConfig(options);
  const { files, hostRoot: hostRootAbsolute } = await listCandidateFiles(
    projectRoot,
    discovery,
  );
  const scanRoot = hostRootAbsolute ?? projectRoot;

  const assets: string[] = [];
  const colors: PaletteColor[] = [];

  for (const relativePath of files) {
    const absolutePath = path.join(scanRoot, relativePath);
    const ext = fileExtension(relativePath);

    if (mode !== "tokens" && ASSET_EXTENSIONS.has(ext)) {
      assets.push(toPosix(relativePath));
    }

    if (mode === "assets") {
      continue;
    }

    if (ext === ".css") {
      colors.push(
        ...(await extractCssCustomProperties(absolutePath, relativePath)),
      );
      continue;
    }

    if (isColorsetContents(relativePath)) {
      colors.push(...(await extractColorset(absolutePath, relativePath)));
      continue;
    }

    if (ext === ".json" && !isSkippedJsonBasename(relativePath)) {
      colors.push(...(await extractJsonTokens(absolutePath, relativePath)));
    }
  }

  assets.sort((a, b) => a.localeCompare(b));
  colors.sort(compareColors);

  return {
    schemaVersion: SCHEMA_VERSION,
    projectRoot,
    ...(hostRootAbsolute !== undefined
      ? { hostRoot: hostRootAbsolute }
      : {}),
    readOnly: true,
    assets: mode === "tokens" ? [] : assets,
    colors: mode === "assets" ? [] : colors,
  };
}

/** Asset paths only (SVG / PNG / JPEG / WebP). */
export async function discoverAssets(root: string): Promise<string[]> {
  const report = await discoverInventory({ root, mode: "assets" });
  return [...report.assets];
}

/** Source token colors from CSS custom properties, JSON tokens, and colorsets. */
export async function discoverTokens(root: string): Promise<PaletteColor[]> {
  const report = await discoverInventory({ root, mode: "tokens" });
  return [...report.colors];
}

/**
 * Inspect discovered source palette colors without adopting them.
 */
export async function inspectPalette(
  root: string,
  options?: Pick<DiscoverOptions, "config" | "discovery">,
): Promise<PaletteColor[]> {
  const report = await discoverInventory({
    root,
    mode: "tokens",
    ...options,
  });
  return [...report.colors];
}

/**
 * Extract dominant opaque colors from a PNG via Sharp + OKLCH clustering.
 * Results are kind `observed`. JPEG/WebP stay inventory-only.
 */
export async function extractPaletteFromImage(
  imagePath: string,
): Promise<PaletteColor[]> {
  const absolutePath = path.resolve(imagePath);
  const ext = fileExtension(absolutePath);
  if (ext !== ".png") {
    throw new Error(
      `palette extract currently supports PNG only (got ${ext || "unknown"})`,
    );
  }

  const { default: sharp } = await import("sharp");
  const { data, info } = await sharp(absolutePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.channels < 3) {
    throw new Error("PNG palette extract requires at least RGB channels");
  }

  const bins = new Map<
    string,
    { count: number; r: number; g: number; b: number }
  >();

  const stride = info.channels;
  const pixelCount = info.width * info.height;
  for (let i = 0; i < pixelCount; i += 1) {
    const offset = i * stride;
    const r = data[offset]!;
    const g = data[offset + 1]!;
    const b = data[offset + 2]!;
    const a = stride >= 4 ? data[offset + 3]! : 255;
    if (a < OPAQUE_ALPHA) {
      continue;
    }

    let oklch: { l: number; c: number; h: number };
    try {
      const color = new Color("srgb", [r / 255, g / 255, b / 255]);
      const coords = color.to("oklch").coords;
      oklch = {
        l: coords[0] ?? 0,
        c: coords[1] ?? 0,
        h: Number.isFinite(coords[2]) ? (coords[2] as number) : 0,
      };
    } catch {
      continue;
    }

    const key = quantizeOklchKey(oklch.l, oklch.c, oklch.h);
    const existing = bins.get(key);
    if (existing) {
      existing.count += 1;
      existing.r += r;
      existing.g += g;
      existing.b += b;
    } else {
      bins.set(key, { count: 1, r, g, b });
    }
  }

  const ranked = [...bins.values()]
    .sort((left, right) => {
      const byCount = right.count - left.count;
      if (byCount !== 0) {
        return byCount;
      }
      const leftOriginal = formatRgbCss(
        Math.round(left.r / left.count),
        Math.round(left.g / left.count),
        Math.round(left.b / left.count),
      );
      const rightOriginal = formatRgbCss(
        Math.round(right.r / right.count),
        Math.round(right.g / right.count),
        Math.round(right.b / right.count),
      );
      return leftOriginal.localeCompare(rightOriginal);
    })
    .slice(0, MAX_DOMINANT);

  const provenanceBase = toPosix(absolutePath);
  return ranked.flatMap((entry, index) => {
    const original = formatRgbCss(
      Math.round(entry.r / entry.count),
      Math.round(entry.g / entry.count),
      Math.round(entry.b / entry.count),
    );
    const color = tryMakeColor({
      kind: "observed",
      name: `dominant-${index + 1}`,
      original,
      provenance: `${provenanceBase}#dominant-${index + 1}`,
    });
    return color === undefined ? [] : [color];
  });
}

function resolveDiscoveryConfig(options: DiscoverOptions): MotifDiscoveryConfig {
  return options.discovery ?? options.config?.discovery ?? {};
}

interface ListCandidateFilesResult {
  readonly files: string[];
  readonly hostRoot?: string;
}

async function listCandidateFiles(
  projectRoot: string,
  discovery: MotifDiscoveryConfig,
): Promise<ListCandidateFilesResult> {
  const hostRootAbsolute = await resolveOptionalHostRoot(
    projectRoot,
    discovery,
  );
  const scanRoot = hostRootAbsolute ?? projectRoot;

  const maxFileBytes = discovery.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const patterns = buildGlobPatterns(discovery.include);
  const matches = await glob(patterns, {
    cwd: scanRoot,
    absolute: false,
    onlyFiles: true,
    dot: true,
    ignore: [...HARD_IGNORE],
  });

  const posixMatches = matches
    .map((entry) => toPosix(entry))
    .filter((relativePath) => !isEnvPath(relativePath))
    .filter((relativePath) => !isHardSkippedSegment(relativePath))
    .filter((relativePath) =>
      isPathUnderRoot(scanRoot, path.join(scanRoot, relativePath)),
    );

  const sized: string[] = [];
  for (const relativePath of posixMatches) {
    try {
      const fileStat = await stat(path.join(scanRoot, relativePath));
      if (!fileStat.isFile() || fileStat.size > maxFileBytes) {
        continue;
      }
      sized.push(relativePath);
    } catch {
      continue;
    }
  }

  const ignored = await gitIgnoredPaths(scanRoot, sized);
  const files = sized
    .filter((relativePath) => !ignored.has(relativePath))
    .sort((a, b) => a.localeCompare(b));

  return hostRootAbsolute !== undefined
    ? { files, hostRoot: hostRootAbsolute }
    : { files };
}

async function resolveOptionalHostRoot(
  projectRoot: string,
  discovery: MotifDiscoveryConfig,
): Promise<string | undefined> {
  const hostRoot = discovery.hostRoot;
  if (hostRoot === undefined) {
    return undefined;
  }

  if (hostRoot.length === 0) {
    throw new Error("hostRoot must not be empty");
  }

  if (isAbsoluteHostRoot(hostRoot)) {
    throw new Error("hostRoot must be relative to the Motif project root");
  }

  const nonEmptyIncludes =
    discovery.include
      ?.map((entry) => entry.trim())
      .filter((entry) => entry.length > 0) ?? [];
  if (nonEmptyIncludes.length === 0) {
    throw new Error("hostRoot requires include");
  }

  const resolved = path.resolve(projectRoot, hostRoot);
  let hostStat;
  try {
    hostStat = await stat(resolved);
  } catch {
    throw new Error(`hostRoot is not a directory: ${hostRoot}`);
  }
  if (!hostStat.isDirectory()) {
    throw new Error(`hostRoot is not a directory: ${hostRoot}`);
  }

  return resolved;
}

function isAbsoluteHostRoot(value: string): boolean {
  if (path.isAbsolute(value)) {
    return true;
  }
  return /^[A-Za-z]:[/\\]/.test(value);
}

function isPathUnderRoot(root: string, absolutePath: string): boolean {
  const relative = path.relative(root, absolutePath);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.isAbsolute(relative))
  );
}

function buildGlobPatterns(include: string[] | undefined): string[] {
  const roots =
    include !== undefined && include.length > 0
      ? include.map((entry) => entry.trim()).filter((entry) => entry.length > 0)
      : ["."];

  const patterns: string[] = [];
  for (const root of roots) {
    const normalized = root.replace(/\\/g, "/").replace(/^\.\//, "");
    if (normalized === "" || normalized === ".") {
      patterns.push("**/*.{svg,png,jpg,jpeg,webp,css,json}");
      patterns.push("**/*.colorset/Contents.json");
      continue;
    }
    const trimmed = normalized.replace(/\/+$/, "");
    if (trimmed.includes("*") || trimmed.includes("?")) {
      patterns.push(trimmed);
      continue;
    }
    patterns.push(`${trimmed}/**/*.{svg,png,jpg,jpeg,webp,css,json}`);
    patterns.push(`${trimmed}/**/*.colorset/Contents.json`);
  }
  return patterns;
}

/**
 * Ask git which paths are ignored. Negation and nested rules are git's job.
 * When the tree is not a git work tree, nothing is treated as git-ignored.
 */
async function gitIgnoredPaths(
  projectRoot: string,
  relativePaths: string[],
): Promise<Set<string>> {
  const ignored = new Set<string>();
  if (relativePaths.length === 0) {
    return ignored;
  }

  try {
    const stdout = await runGitCheckIgnore(projectRoot, relativePaths);
    for (const entry of stdout.split("\0")) {
      if (entry.length > 0) {
        ignored.add(toPosix(entry));
      }
    }
  } catch {
    // Not a git repo / git unavailable: hard ignores already applied.
  }

  return ignored;
}

function runGitCheckIgnore(
  projectRoot: string,
  relativePaths: string[],
): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "git",
      ["-C", projectRoot, "check-ignore", "--stdin", "-z"],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    const chunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      errChunks.push(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      const stdout = Buffer.concat(chunks).toString("utf8");
      // 0 = some ignored, 1 = none ignored; both are success for filtering.
      if (code === 0 || code === 1) {
        resolve(stdout);
        return;
      }
      reject(
        new Error(
          `git check-ignore failed (${code ?? "unknown"}): ${Buffer.concat(errChunks).toString("utf8")}`,
        ),
      );
    });
    child.stdin.end(Buffer.from(`${relativePaths.join("\0")}\0`));
  });
}

function isEnvPath(relativePath: string): boolean {
  return relativePath.split("/").some((segment) => {
    if (segment === ".env") {
      return true;
    }
    return segment.startsWith(".env.");
  });
}

function isHardSkippedSegment(relativePath: string): boolean {
  return relativePath
    .split("/")
    .some(
      (segment) =>
        segment === "node_modules" ||
        segment === "target" ||
        segment === ".git" ||
        segment === ".motif",
    );
}

function fileExtension(relativePath: string): string {
  return path.extname(relativePath).toLowerCase();
}

function isColorsetContents(relativePath: string): boolean {
  const posix = toPosix(relativePath);
  return /(^|\/)[^/]+\.colorset\/Contents\.json$/i.test(posix);
}

function isSkippedJsonBasename(relativePath: string): boolean {
  return SKIPPED_JSON_BASENAMES.has(path.basename(relativePath).toLowerCase());
}

async function extractCssCustomProperties(
  absolutePath: string,
  relativePath: string,
): Promise<PaletteColor[]> {
  const css = await readFile(absolutePath, "utf8");
  const root = postcss.parse(css, { from: absolutePath });
  const declarations: Array<{
    prop: string;
    value: string;
    line: number | undefined;
  }> = [];
  const vars = new Map<string, string>();

  root.walkDecls((decl) => {
    if (!decl.prop.startsWith("--")) {
      return;
    }
    const original = decl.value.trim();
    if (original.length === 0) {
      return;
    }
    vars.set(decl.prop, original);
    declarations.push({
      prop: decl.prop,
      value: original,
      line: decl.source?.start?.line,
    });
  });

  const colors: PaletteColor[] = [];
  const posix = toPosix(relativePath);

  for (const decl of declarations) {
    const resolved = resolveCssVarValue(decl.value, vars);
    if (resolved === undefined || !isCssColorValue(resolved)) {
      continue;
    }
    const provenance =
      decl.line === undefined
        ? `${posix}:${decl.prop}`
        : `${posix}:${decl.line}:${decl.prop}`;
    const color = tryMakeColor({
      kind: "source",
      name: decl.prop.slice(2) || decl.prop,
      original: isCssColorValue(decl.value) ? decl.value : resolved,
      provenance,
    });
    if (color !== undefined) {
      colors.push(color);
    }
  }

  return colors;
}

function resolveCssVarValue(
  value: string,
  vars: Map<string, string>,
  seen: Set<string> = new Set(),
): string | undefined {
  const trimmed = value.trim();
  const match = /^var\(\s*(--[\w-]+)\s*(?:,\s*((?:.|\s)+))?\)\s*$/i.exec(
    trimmed,
  );
  if (match === null) {
    return trimmed;
  }
  const name = match[1]!;
  if (seen.has(name)) {
    return undefined;
  }
  seen.add(name);
  const next = vars.get(name);
  if (next !== undefined) {
    return resolveCssVarValue(next, vars, seen);
  }
  const fallback = match[2]?.trim();
  if (fallback !== undefined && fallback.length > 0) {
    return resolveCssVarValue(fallback, vars, seen);
  }
  return undefined;
}

async function extractColorset(
  absolutePath: string,
  relativePath: string,
): Promise<PaletteColor[]> {
  const posix = toPosix(relativePath);
  const colorsetDir = path.posix.basename(path.posix.dirname(posix));
  const name = colorsetDir.replace(/\.colorset$/i, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(absolutePath, "utf8"));
  } catch {
    return [];
  }

  if (!isRecord(parsed) || !Array.isArray(parsed.colors)) {
    return [];
  }

  for (const entry of parsed.colors) {
    if (!isRecord(entry) || !isRecord(entry.color)) {
      continue;
    }
    const components = isRecord(entry.color.components)
      ? entry.color.components
      : undefined;
    if (components === undefined) {
      continue;
    }
    const original = colorsetComponentText(components);
    if (original === undefined) {
      continue;
    }
    const color = tryMakeColor({
      kind: "source",
      name,
      original,
      provenance: `${posix}:${name}`,
    });
    return color === undefined ? [] : [color];
  }
  return [];
}

function colorsetComponentText(
  components: Record<string, unknown>,
): string | undefined {
  const red = componentNumber(components.red);
  const green = componentNumber(components.green);
  const blue = componentNumber(components.blue);
  if (red === undefined || green === undefined || blue === undefined) {
    return undefined;
  }
  const alpha = componentNumber(components.alpha);
  // Apple stores sRGB components in 0–1; keep that scale in modern CSS.
  if (alpha !== undefined && alpha < 1) {
    return `color(srgb ${formatComponent(red)} ${formatComponent(green)} ${formatComponent(blue)} / ${formatComponent(alpha)})`;
  }
  return `color(srgb ${formatComponent(red)} ${formatComponent(green)} ${formatComponent(blue)})`;
}

function componentNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number.parseFloat(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function formatComponent(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }
  const fixed = value.toFixed(6).replace(/\.?0+$/, "");
  return fixed.length > 0 ? fixed : "0";
}

async function extractJsonTokens(
  absolutePath: string,
  relativePath: string,
): Promise<PaletteColor[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(absolutePath, "utf8"));
  } catch {
    return [];
  }

  const colors: PaletteColor[] = [];
  const posix = toPosix(relativePath);

  walkJsonTokens(parsed, "", (tokenPath, original) => {
    const color = tryMakeColor({
      kind: "source",
      name: tokenPath || path.basename(relativePath, ".json"),
      original,
      provenance: `${posix}:${tokenPath || "$"}`,
    });
    if (color !== undefined) {
      colors.push(color);
    }
  });

  return colors;
}

function walkJsonTokens(
  value: unknown,
  tokenPath: string,
  visit: (tokenPath: string, original: string) => void,
): void {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      walkJsonTokens(
        entry,
        tokenPath ? `${tokenPath}[${index}]` : `[${index}]`,
        visit,
      );
    });
    return;
  }

  if (!isRecord(value)) {
    return;
  }

  const type = value.$type ?? value.type;
  const rawValue = value.$value ?? value.value;
  if (
    type === "color" &&
    typeof rawValue === "string" &&
    rawValue.trim().length > 0
  ) {
    visit(tokenPath || "color", rawValue.trim());
  }

  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith("$") || key === "type" || key === "value") {
      continue;
    }
    const next = tokenPath ? `${tokenPath}.${key}` : key;
    if (typeof child === "string" && looksLikeColorLiteral(child)) {
      visit(next, child.trim());
      continue;
    }
    walkJsonTokens(child, next, visit);
  }
}

function looksLikeColorLiteral(value: string): boolean {
  const trimmed = value.trim();
  return (
    /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed) ||
    /^(?:rgb|rgba|hsl|hsla|oklch|oklab|color)\(/i.test(trimmed)
  );
}

function tryMakeColor(input: {
  kind: PaletteColor["kind"];
  name: string;
  original: string;
  provenance: string;
}): PaletteColor | undefined {
  const normalized = tryNormalizeColorText(input.original);
  if (normalized === undefined) {
    return undefined;
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: input.kind,
    name: input.name,
    original: input.original,
    normalized,
    provenance: input.provenance,
  };
}

function isCssColorValue(value: string): boolean {
  return tryNormalizeColorText(value) !== undefined;
}

function tryNormalizeColorText(original: string): string | undefined {
  const trimmed = original.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  // Unresolved CSS aliases are not colors.
  if (/^var\(/i.test(trimmed)) {
    return undefined;
  }
  try {
    return new Color(trimmed).toString();
  } catch {
    return undefined;
  }
}

function quantizeOklchKey(l: number, c: number, h: number): string {
  const lq = Math.round(l / OKLCH_L_STEP) * OKLCH_L_STEP;
  const cq = Math.round(c / OKLCH_C_STEP) * OKLCH_C_STEP;
  const hue = ((h % 360) + 360) % 360;
  const hq = Math.round(hue / OKLCH_H_STEP) * OKLCH_H_STEP;
  return `${lq.toFixed(4)},${cq.toFixed(4)},${hq.toFixed(1)}`;
}

function formatRgbCss(r: number, g: number, b: number): string {
  return `rgb(${r} ${g} ${b})`;
}

function compareColors(left: PaletteColor, right: PaletteColor): number {
  const byKind = left.kind.localeCompare(right.kind);
  if (byKind !== 0) {
    return byKind;
  }
  const byName = left.name.localeCompare(right.name);
  if (byName !== 0) {
    return byName;
  }
  return left.provenance.localeCompare(right.provenance);
}

function toPosix(value: string): string {
  return value.split(path.sep).join("/");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
