import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CARGO_TOML_REL = path.join("native", "motif-svg", "Cargo.toml");
const RELEASE_REL = path.join("native", "motif-svg", "target", "release", "motif-svg");
const DEBUG_REL = path.join("native", "motif-svg", "target", "debug", "motif-svg");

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

interface MotifSvgErrorBody {
  ok: false;
  error: string;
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

/**
 * Probe motif-svg availability and version. Never throws when the binary is missing.
 */
export function motifSvgVersion(): MotifSvgVersion {
  const binary = resolveMotifSvgBinary();
  if (binary === undefined) {
    return { available: false };
  }

  const result = spawnSync(binary, ["version"], {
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

  const result = spawnSync(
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
