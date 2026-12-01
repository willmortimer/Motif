import * as childProcess from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CARGO_TOML_REL = path.join("native", "motif-svg", "Cargo.toml");
const RELEASE_REL = path.join("native", "motif-svg", "target", "release", "motif-svg");
const DEBUG_REL = path.join("native", "motif-svg", "target", "debug", "motif-svg");

/** Module-scope version handshake cache keyed by resolved binary path. */
const versionCache = new Map<string, MotifSvgVersion>();
let versionProbeCount = 0;

export interface MotifSvgVersion {
  available: boolean;
  name?: string;
  resvg?: string;
  path?: string;
}

export interface MotifSvgRenderResult {
  ok: boolean;
  width: number;
  height: number;
  output: string;
}

export interface MotifSvgBatchJob {
  id: string;
  file: string;
  width: number;
  height: number;
  output: string;
}

export interface MotifSvgBatchItemResult {
  id: string;
  width: number;
  height: number;
  output: string;
}

export interface MotifSvgBatchResult {
  ok: true;
  name: string;
  resvg: string;
  count: number;
  items: MotifSvgBatchItemResult[];
}

export interface MotifSvgBoundsRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MotifSvgResolvedNode {
  id: string | null;
  tag: string;
  anchors: Array<[number, number]>;
  extrema: Array<[number, number]>;
  bounds: MotifSvgBoundsRect;
}

export interface MotifSvgResolvedResult {
  ok: true;
  name: string;
  resvg: string;
  viewBox: [number, number, number, number];
  inkBounds: MotifSvgBoundsRect | null;
  nodes: MotifSvgResolvedNode[];
}

interface MotifSvgErrorBody {
  ok: false;
  error: string;
}

/**
 * Clear the cached `motif-svg version` handshake (for tests).
 */
export function resetMotifSvgVersionCache(): void {
  versionCache.clear();
  versionProbeCount = 0;
}

/** How many times the version command actually spawned since the last reset. */
export function motifSvgVersionProbeCount(): number {
  return versionProbeCount;
}

/**
 * Walk upward from `startDir` until `native/motif-svg/Cargo.toml` is found.
 */
export function findMotifSvgRepoRoot(startDir: string = process.cwd()): string | undefined {
  let dir = path.resolve(startDir);
  for (;;) {
    if (existsSync(path.join(dir, CARGO_TOML_REL))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) {
      return undefined;
    }
    dir = parent;
  }
}

function candidateStarts(): string[] {
  const starts: string[] = [process.cwd()];
  try {
    const moduleDir = path.dirname(fileURLToPath(import.meta.url));
    if (!starts.includes(moduleDir)) {
      starts.push(moduleDir);
    }
  } catch {
    // import.meta.url unavailable in unusual runtimes; cwd-only is fine.
  }
  return starts;
}

/**
 * Resolve motif-svg binary path, first existing win:
 * 1. MOTIF_SVG
 * 2. native/motif-svg/target/release/motif-svg
 * 3. native/motif-svg/target/debug/motif-svg
 */
export function resolveMotifSvgBinary(): string | undefined {
  const envPath = process.env.MOTIF_SVG;
  if (envPath !== undefined && envPath.length > 0 && existsSync(envPath)) {
    return envPath;
  }

  for (const start of candidateStarts()) {
    const root = findMotifSvgRepoRoot(start);
    if (root === undefined) {
      continue;
    }
    const release = path.join(root, RELEASE_REL);
    if (existsSync(release)) {
      return release;
    }
    const debug = path.join(root, DEBUG_REL);
    if (existsSync(debug)) {
      return debug;
    }
  }

  return undefined;
}

function parseJsonStdout(stdout: string): unknown {
  const trimmed = stdout.trim();
  if (trimmed.length === 0) {
    throw new Error("motif-svg produced empty stdout");
  }
  return JSON.parse(trimmed) as unknown;
}

function isErrorBody(value: unknown): value is MotifSvgErrorBody {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    (value as { ok: unknown }).ok === false &&
    "error" in value &&
    typeof (value as { error: unknown }).error === "string"
  );
}

function probeMotifSvgVersion(binary: string): MotifSvgVersion {
  const result = childProcess.spawnSync(binary, ["version"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });

  if (result.error !== undefined || result.status !== 0) {
    return { available: false, path: binary };
  }

  try {
    const parsed = parseJsonStdout(result.stdout ?? "");
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      isErrorBody(parsed)
    ) {
      return { available: false, path: binary };
    }

    const record = parsed as Record<string, unknown>;
    const out: MotifSvgVersion = { available: true, path: binary };
    if (typeof record.name === "string") {
      out.name = record.name;
    }
    if (typeof record.resvg === "string") {
      out.resvg = record.resvg;
    }
    return out;
  } catch {
    return { available: false, path: binary };
  }
}

/**
 * Probe motif-svg availability and version. Never throws when the binary is missing.
 * Probes for a resolved binary path are cached in module scope.
 */
export function motifSvgVersion(): MotifSvgVersion {
  const binary = resolveMotifSvgBinary();
  if (binary === undefined) {
    return { available: false };
  }

  const cached = versionCache.get(binary);
  if (cached !== undefined) {
    return cached;
  }

  versionProbeCount += 1;
  const probed = probeMotifSvgVersion(binary);
  versionCache.set(binary, probed);
  return probed;
}

/**
 * Rasterize an SVG file via `motif-svg render`. Passes a file path only (never SVG XML).
 */
export function motifSvgRender(
  svgPath: string,
  width: number,
  height: number,
  outPath: string,
): MotifSvgRenderResult {
  const binary = resolveMotifSvgBinary();
  if (binary === undefined) {
    throw new Error(
      "motif-svg binary not found. Set MOTIF_SVG or build native/motif-svg (release or debug).",
    );
  }

  const result = childProcess.spawnSync(
    binary,
    [
      "render",
      svgPath,
      "--width",
      String(width),
      "--height",
      String(height),
      "--output",
      outPath,
    ],
    {
      encoding: "utf8",
      maxBuffer: 1024 * 1024,
    },
  );

  if (result.error !== undefined) {
    throw new Error(`motif-svg render failed to spawn: ${result.error.message}`);
  }

  let parsed: unknown;
  try {
    parsed = parseJsonStdout(result.stdout ?? "");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `motif-svg render returned unreadable JSON (exit ${String(result.status)}): ${detail}`,
    );
  }

  if (isErrorBody(parsed) || result.status !== 0) {
    const message = isErrorBody(parsed)
      ? parsed.error
      : `motif-svg render exited with code ${String(result.status)}`;
    throw new Error(message);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { ok?: unknown }).ok !== true
  ) {
    throw new Error("motif-svg render returned unexpected JSON");
  }

  const body = parsed as Record<string, unknown>;
  if (
    typeof body.width !== "number" ||
    typeof body.height !== "number" ||
    typeof body.output !== "string"
  ) {
    throw new Error("motif-svg render returned unexpected JSON shape");
  }

  return {
    ok: true,
    width: body.width,
    height: body.height,
    output: body.output,
  };
}

/**
 * Rasterize many SVG files via a single `motif-svg batch --jobs` spawn.
 *
 * When `jobsFilePath` is omitted, writes a temporary jobs JSON and deletes it
 * after the process exits. Callers that already own a temp directory (e.g.
 * `rasterizeSvgsToPng`) should pass `jobsFilePath` so only one jobs file is used.
 */
export function motifSvgBatch(
  jobs: readonly MotifSvgBatchJob[],
  jobsFilePath?: string,
): MotifSvgBatchResult {
  const binary = resolveMotifSvgBinary();
  if (binary === undefined) {
    throw new Error(
      "motif-svg binary not found. Set MOTIF_SVG or build native/motif-svg (release or debug).",
    );
  }

  if (jobsFilePath !== undefined) {
    writeFileSync(jobsFilePath, JSON.stringify({ items: jobs }), "utf8");
    return spawnMotifSvgBatch(binary, jobsFilePath);
  }

  const dir = mkdtempSync(path.join(tmpdir(), "motif-svg-batch-jobs-"));
  const jobsPath = path.join(dir, "jobs.json");
  try {
    writeFileSync(jobsPath, JSON.stringify({ items: jobs }), "utf8");
    return spawnMotifSvgBatch(binary, jobsPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Resolve SVG geometry via a single `motif-svg resolved --file` spawn.
 * Writes `svg` to a temporary file, then deletes it after the process exits.
 */
export function motifSvgResolved(svg: string): MotifSvgResolvedResult {
  const binary = resolveMotifSvgBinary();
  if (binary === undefined) {
    throw new Error(
      "motif-svg binary not found. Set MOTIF_SVG or build native/motif-svg (release or debug).",
    );
  }

  const dir = mkdtempSync(path.join(tmpdir(), "motif-svg-resolved-"));
  const svgPath = path.join(dir, "input.svg");
  try {
    writeFileSync(svgPath, svg, "utf8");
    return spawnMotifSvgResolved(binary, svgPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function spawnMotifSvgResolved(
  binary: string,
  svgPath: string,
): MotifSvgResolvedResult {
  const result = childProcess.spawnSync(
    binary,
    ["resolved", "--file", svgPath],
    {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    },
  );

  if (result.error !== undefined) {
    throw new Error(
      `motif-svg resolved failed to spawn: ${result.error.message}`,
    );
  }

  let parsed: unknown;
  try {
    parsed = parseJsonStdout(result.stdout ?? "");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `motif-svg resolved returned unreadable JSON (exit ${String(result.status)}): ${detail}`,
    );
  }

  if (isErrorBody(parsed) || result.status !== 0) {
    const message = isErrorBody(parsed)
      ? parsed.error
      : `motif-svg resolved exited with code ${String(result.status)}`;
    throw new Error(message);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { ok?: unknown }).ok !== true
  ) {
    throw new Error("motif-svg resolved returned unexpected JSON");
  }

  const body = parsed as Record<string, unknown>;
  if (
    typeof body.name !== "string" ||
    typeof body.resvg !== "string" ||
    !Array.isArray(body.viewBox) ||
    body.viewBox.length !== 4 ||
    !body.viewBox.every((n) => typeof n === "number") ||
    !Array.isArray(body.nodes)
  ) {
    throw new Error("motif-svg resolved returned unexpected JSON shape");
  }

  const inkBounds = parseBoundsRectOrNull(body.inkBounds);
  const nodes: MotifSvgResolvedNode[] = [];
  for (const entry of body.nodes) {
    const node = parseResolvedNode(entry);
    if (node === undefined) {
      throw new Error("motif-svg resolved returned unexpected node JSON shape");
    }
    nodes.push(node);
  }

  return {
    ok: true,
    name: body.name,
    resvg: body.resvg,
    viewBox: body.viewBox as [number, number, number, number],
    inkBounds,
    nodes,
  };
}

function parseBoundsRectOrNull(value: unknown): MotifSvgBoundsRect | null {
  if (value === null) {
    return null;
  }
  const rect = parseBoundsRect(value);
  if (rect === undefined) {
    throw new Error("motif-svg resolved returned unexpected inkBounds JSON");
  }
  return rect;
}

function parseBoundsRect(value: unknown): MotifSvgBoundsRect | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.x !== "number" ||
    typeof record.y !== "number" ||
    typeof record.width !== "number" ||
    typeof record.height !== "number"
  ) {
    return undefined;
  }
  return {
    x: record.x,
    y: record.y,
    width: record.width,
    height: record.height,
  };
}

function parsePointPairs(value: unknown): Array<[number, number]> | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const points: Array<[number, number]> = [];
  for (const entry of value) {
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      typeof entry[0] !== "number" ||
      typeof entry[1] !== "number"
    ) {
      return undefined;
    }
    points.push([entry[0], entry[1]]);
  }
  return points;
}

function parseResolvedNode(value: unknown): MotifSvgResolvedNode | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.tag !== "string") {
    return undefined;
  }
  if (!(record.id === null || typeof record.id === "string")) {
    return undefined;
  }
  const anchors = parsePointPairs(record.anchors);
  const extrema = parsePointPairs(record.extrema);
  const bounds = parseBoundsRect(record.bounds);
  if (anchors === undefined || extrema === undefined || bounds === undefined) {
    return undefined;
  }
  return {
    id: record.id,
    tag: record.tag,
    anchors,
    extrema,
    bounds,
  };
}

function spawnMotifSvgBatch(binary: string, jobsPath: string): MotifSvgBatchResult {
  const result = childProcess.spawnSync(binary, ["batch", "--jobs", jobsPath], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });

  if (result.error !== undefined) {
    throw new Error(`motif-svg batch failed to spawn: ${result.error.message}`);
  }

  let parsed: unknown;
  try {
    parsed = parseJsonStdout(result.stdout ?? "");
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `motif-svg batch returned unreadable JSON (exit ${String(result.status)}): ${detail}`,
    );
  }

  if (isErrorBody(parsed) || result.status !== 0) {
    const message = isErrorBody(parsed)
      ? parsed.error
      : `motif-svg batch exited with code ${String(result.status)}`;
    throw new Error(message);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    (parsed as { ok?: unknown }).ok !== true
  ) {
    throw new Error("motif-svg batch returned unexpected JSON");
  }

  const body = parsed as Record<string, unknown>;
  if (
    typeof body.name !== "string" ||
    typeof body.resvg !== "string" ||
    typeof body.count !== "number" ||
    !Array.isArray(body.items)
  ) {
    throw new Error("motif-svg batch returned unexpected JSON shape");
  }

  const items: MotifSvgBatchItemResult[] = [];
  for (const entry of body.items) {
    if (
      typeof entry !== "object" ||
      entry === null ||
      typeof (entry as { id?: unknown }).id !== "string" ||
      typeof (entry as { width?: unknown }).width !== "number" ||
      typeof (entry as { height?: unknown }).height !== "number" ||
      typeof (entry as { output?: unknown }).output !== "string"
    ) {
      throw new Error("motif-svg batch returned unexpected item JSON shape");
    }
    const item = entry as MotifSvgBatchItemResult;
    items.push({
      id: item.id,
      width: item.width,
      height: item.height,
      output: item.output,
    });
  }

  return {
    ok: true,
    name: body.name,
    resvg: body.resvg,
    count: body.count,
    items,
  };
}
