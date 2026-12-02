import { deflateSync, inflateSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import path from "node:path";

import type { DiscoveryReport, PaletteColor } from "@motif/contracts";
import Color from "colorjs.io";
import postcss from "postcss";
import { glob } from "tinyglobby";

const SCHEMA_VERSION = 1 as const;
const HARD_IGNORE = [
  "**/node_modules/**",
  "**/target/**",
  "**/.git/**",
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

export type DiscoverMode = "all" | "assets" | "tokens";

export interface DiscoverOptions {
  readonly root: string;
  readonly mode?: DiscoverMode;
}

/**
 * Read-only host inventory. Never writes identity files or adopts a palette.
 */
export async function discoverInventory(
  options: DiscoverOptions,
): Promise<DiscoveryReport> {
  const projectRoot = path.resolve(options.root);
  const mode = options.mode ?? "all";
  const files = await listCandidateFiles(projectRoot);

  const assets: string[] = [];
  const colors: PaletteColor[] = [];

  for (const relativePath of files) {
    const absolutePath = path.join(projectRoot, relativePath);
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
export async function inspectPalette(root: string): Promise<PaletteColor[]> {
  return discoverTokens(root);
}

/**
 * Extract dominant opaque colors from a PNG. Results are kind `observed`.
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

  const bytes = await readFile(absolutePath);
  const { width, height, rgba } = decodePngRgba(bytes);
  const counts = new Map<string, { count: number; original: string }>();

  for (let i = 0; i < width * height; i += 1) {
    const offset = i * 4;
    const r = rgba[offset]!;
    const g = rgba[offset + 1]!;
    const b = rgba[offset + 2]!;
    const a = rgba[offset + 3]!;
    if (a < OPAQUE_ALPHA) {
      continue;
    }
    const original = formatRgbCss(r, g, b);
    const key = `${r},${g},${b}`;
    const existing = counts.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      counts.set(key, { count: 1, original });
    }
  }

  const ranked = [...counts.entries()]
    .sort((left, right) => {
      const byCount = right[1].count - left[1].count;
      if (byCount !== 0) {
        return byCount;
      }
      return left[1].original.localeCompare(right[1].original);
    })
    .slice(0, MAX_DOMINANT);

  const provenanceBase = toPosix(absolutePath);
  return ranked.map((entry, index) => {
    const original = entry[1].original;
    return makeColor({
      kind: "observed",
      name: `dominant-${index + 1}`,
      original,
      provenance: `${provenanceBase}#dominant-${index + 1}`,
    });
  });
}

async function listCandidateFiles(projectRoot: string): Promise<string[]> {
  const gitignoreIgnores = await loadGitignoreIgnores(projectRoot);
  const matches = await glob(
    ["**/*.{svg,png,jpg,jpeg,webp,css,json}", "**/*.colorset/Contents.json"],
    {
      cwd: projectRoot,
      absolute: false,
      onlyFiles: true,
      dot: true,
      ignore: [...HARD_IGNORE, ...gitignoreIgnores],
    },
  );

  return matches
    .map((entry) => toPosix(entry))
    .filter((relativePath) => !isEnvPath(relativePath))
    .filter((relativePath) => !isHardSkippedSegment(relativePath))
    .sort((a, b) => a.localeCompare(b));
}

async function loadGitignoreIgnores(projectRoot: string): Promise<string[]> {
  const gitignorePath = path.join(projectRoot, ".gitignore");
  let raw: string;
  try {
    raw = await readFile(gitignorePath, "utf8");
  } catch {
    return [];
  }

  const ignores: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (
      trimmed.length === 0 ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("!")
    ) {
      continue;
    }
    const pattern = trimmed.replace(/^\//, "");
    if (pattern.endsWith("/")) {
      ignores.push(`**/${pattern}**`);
      ignores.push(`${pattern}**`);
    } else if (pattern.includes("/")) {
      ignores.push(pattern);
      ignores.push(`**/${pattern}`);
    } else {
      ignores.push(`**/${pattern}`);
      ignores.push(`**/${pattern}/**`);
    }
  }
  return ignores;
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
        segment === ".git",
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
  const colors: PaletteColor[] = [];

  root.walkDecls((decl) => {
    if (!decl.prop.startsWith("--")) {
      return;
    }
    const original = decl.value.trim();
    if (original.length === 0) {
      return;
    }
    const line = decl.source?.start?.line;
    const posix = toPosix(relativePath);
    const provenance =
      line === undefined
        ? `${posix}:${decl.prop}`
        : `${posix}:${line}:${decl.prop}`;
    colors.push(
      makeColor({
        kind: "source",
        name: decl.prop.slice(2) || decl.prop,
        original,
        provenance,
      }),
    );
  });

  return colors;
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
    return [
      makeColor({
        kind: "source",
        name,
        original,
        provenance: `${posix}:${name}`,
      }),
    ];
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
    colors.push(
      makeColor({
        kind: "source",
        name: tokenPath || path.basename(relativePath, ".json"),
        original,
        provenance: `${posix}:${tokenPath || "$"}`,
      }),
    );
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
    walkJsonTokens(child, next, visit);
  }
}

function makeColor(input: {
  kind: PaletteColor["kind"];
  name: string;
  original: string;
  provenance: string;
}): PaletteColor {
  return {
    schemaVersion: SCHEMA_VERSION,
    kind: input.kind,
    name: input.name,
    original: input.original,
    normalized: normalizeColorText(input.original),
    provenance: input.provenance,
  };
}

function normalizeColorText(original: string): string {
  const trimmed = original.trim();
  try {
    const color = new Color(trimmed);
    return color.toString();
  } catch {
    return trimmed;
  }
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

/** Decode an 8-bit RGB/RGBA PNG into interleaved RGBA bytes. */
export function decodePngRgba(bytes: Uint8Array): {
  width: number;
  height: number;
  rgba: Uint8Array;
} {
  if (bytes.length < 8 || !hasPngSignature(bytes)) {
    throw new Error("Not a PNG file");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = -1;
  const compressed: Buffer[] = [];

  while (offset + 8 <= bytes.length) {
    const length = readUint32(bytes, offset);
    const type = String.fromCharCode(
      bytes[offset + 4]!,
      bytes[offset + 5]!,
      bytes[offset + 6]!,
      bytes[offset + 7]!,
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new Error("Truncated PNG chunk");
    }
    const data = bytes.subarray(dataStart, dataEnd);

    if (type === "IHDR") {
      width = readUint32(data, 0);
      height = readUint32(data, 4);
      bitDepth = data[8]!;
      colorType = data[9]!;
    } else if (type === "IDAT") {
      compressed.push(Buffer.from(data));
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width <= 0 || height <= 0) {
    throw new Error("PNG missing IHDR");
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}); expected 8-bit RGB or RGBA`,
    );
  }

  const inflated = inflateSync(Buffer.concat(compressed));
  const channels = colorType === 6 ? 4 : 3;
  const rgba = new Uint8Array(width * height * 4);
  let src = 0;
  let dst = 0;

  for (let y = 0; y < height; y += 1) {
    const filter = inflated[src]!;
    src += 1;
    if (filter !== 0) {
      throw new Error(`Unsupported PNG filter method ${filter}`);
    }
    for (let x = 0; x < width; x += 1) {
      rgba[dst] = inflated[src]!;
      rgba[dst + 1] = inflated[src + 1]!;
      rgba[dst + 2] = inflated[src + 2]!;
      rgba[dst + 3] = channels === 4 ? inflated[src + 3]! : 255;
      src += channels;
      dst += 4;
    }
  }

  return { width, height, rgba };
}

function hasPngSignature(bytes: Uint8Array): boolean {
  return (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

/** Build a filter-None RGB/RGBA PNG for tests. */
export function encodeSolidPng(options: {
  width: number;
  height: number;
  r: number;
  g: number;
  b: number;
  a?: number;
}): Uint8Array {
  const { width, height, r, g, b } = options;
  const a = options.a ?? 255;
  const colorType = a === 255 ? 2 : 6;
  const channels = colorType === 6 ? 4 : 3;
  const raw = Buffer.alloc((width * channels + 1) * height);
  let offset = 0;
  for (let y = 0; y < height; y += 1) {
    raw[offset] = 0;
    offset += 1;
    for (let x = 0; x < width; x += 1) {
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      if (channels === 4) {
        raw[offset + 3] = a;
      }
      offset += channels;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = deflateSync(raw);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])), 0);
  return Buffer.concat([length, typeBytes, data, crc]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
