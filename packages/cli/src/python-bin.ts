import { spawn } from "node:child_process";
import { Buffer } from "node:buffer";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  findCheckoutRoot,
  resolveManifestPath,
  resolveMotifRuntime,
  type ResolvedRuntime,
} from "./runtime.ts";

export {
  DEFAULT_RUNTIME_PIN,
  findCheckoutRoot,
  findProjectRoot,
  hasCompleteRuntimeManifest,
  installedRuntimeRoot,
  isGlobalLauncher,
  readProjectRuntimePin,
  readRuntimeManifest,
  resolveManifestPath,
  resolveMotifRuntime,
  resolveRuntimePin,
  type ResolvedRuntime,
  type ResolveMotifRuntimeOptions,
  type RuntimeManifest,
  type RuntimeSource,
} from "./runtime.ts";

export const SERVICE_HOST = "127.0.0.1";
export const SERVICE_PORT = 4781;

export function serviceBaseUrl(port: number = SERVICE_PORT): string {
  return `http://${SERVICE_HOST}:${port}`;
}

/**
 * Walk upward for a Motif checkout (developer path).
 * Kept for in-repo developer tooling (doctor typography probe, etc.).
 */
export function findRepoRoot(startDir: string): string | undefined {
  return findCheckoutRoot(startDir);
}

/**
 * Interpreter order:
 * `MOTIF_PYTHON`, manifest `python`, `<root>/python/.venv/bin/python`, then `python3`.
 */
export function resolvePython(
  runtimeOrRoot: ResolvedRuntime | string,
): string {
  const configured = process.env.MOTIF_PYTHON;
  if (configured !== undefined && configured.length > 0) {
    return configured;
  }

  if (typeof runtimeOrRoot !== "string") {
    const manifestPython = runtimeOrRoot.manifest?.python;
    if (manifestPython !== undefined && manifestPython.length > 0) {
      const fromManifest = resolveManifestPath(runtimeOrRoot.root, manifestPython);
      if (existsSync(fromManifest)) {
        return fromManifest;
      }
    }
    const venvPython = path.join(
      runtimeOrRoot.root,
      "python",
      ".venv",
      "bin",
      "python",
    );
    if (existsSync(venvPython)) {
      return venvPython;
    }
    return "python3";
  }

  const venvPython = path.join(runtimeOrRoot, "python", ".venv", "bin", "python");
  if (existsSync(venvPython)) {
    return venvPython;
  }
  return "python3";
}

/**
 * Motif checkout root relative to this module (developer path).
 * Does not consult `MOTIF_RUNTIME` or the installed version pin.
 */
export function repoRootFromHere(): string | undefined {
  return findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
}

/**
 * Prefer versioned / env runtime from the process cwd (project pin walk).
 * Checkout fallback only when this CLI package lives inside a Motif checkout.
 */
export function runtimeFromHere(
  startDir: string = process.cwd(),
): ResolvedRuntime | undefined {
  return resolveMotifRuntime(startDir, {
    cliModuleDir: path.dirname(fileURLToPath(import.meta.url)),
  });
}

/**
 * PYTHONPATH for a resolved runtime or checkout: `<root>/python`, prepended
 * to any existing PYTHONPATH. Callers do not need to set PYTHONPATH themselves.
 */
export function pythonPathForRuntime(runtime: ResolvedRuntime): string {
  const pythonDir = runtime.pythonDir;
  const existingPythonPath = process.env.PYTHONPATH;
  if (existingPythonPath === undefined || existingPythonPath.length === 0) {
    return pythonDir;
  }
  return `${pythonDir}${path.delimiter}${existingPythonPath}`;
}

export function motifSvgPathForRuntime(
  runtime: ResolvedRuntime,
): string | undefined {
  if (runtime.manifest === undefined) {
    return undefined;
  }
  return resolveManifestPath(runtime.root, runtime.manifest.motifSvg);
}

export function workerPathForRuntime(
  runtime: ResolvedRuntime,
): string | undefined {
  if (runtime.manifest === undefined) {
    return undefined;
  }
  const worker = resolveManifestPath(runtime.root, runtime.manifest.worker);
  if (!existsSync(worker)) {
    return undefined;
  }
  return worker;
}

export interface PythonRun {
  readonly kind: "unavailable" | "completed";
  readonly exitCode: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly message?: string;
}

export async function runPythonModule(
  moduleArgs: readonly string[],
  stdin: string,
): Promise<PythonRun> {
  const runtime = runtimeFromHere();
  if (runtime === undefined) {
    return {
      kind: "unavailable",
      exitCode: null,
      stdout: "",
      stderr: "",
      message: "Motif Python package was not found",
    };
  }
  const pythonDir = runtime.pythonDir;
  const interpreter = resolvePython(runtime);
  const pythonPath = pythonPathForRuntime(runtime);

  return new Promise((resolve) => {
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;
    const child = spawn(interpreter, ["-m", ...moduleArgs], {
      cwd: pythonDir,
      env: {
        ...process.env,
        PYTHONPATH: pythonPath,
        PYTHONDONTWRITEBYTECODE: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const finish = (result: PythonRun): void => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(result);
    };
    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdoutChunks.push(asBuffer(chunk));
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderrChunks.push(asBuffer(chunk));
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      const missing =
        error.code === "ENOENT" || error.code === "EACCES" || error.code === "ENOTDIR";
      finish({
        kind: missing ? "unavailable" : "completed",
        exitCode: null,
        stdout: collect(stdoutChunks),
        stderr: missing ? "" : error.message,
        ...(missing ? { message: "Python is not available" } : {}),
      });
    });
    child.on("close", (exitCode) => {
      const stdout = collect(stdoutChunks);
      const stderr = collect(stderrChunks);
      const missingModule =
        stderr.includes("ModuleNotFoundError") ||
        (stderr.includes("No module named") && stderr.includes("motif_server"));
      finish({
        kind: missingModule ? "unavailable" : "completed",
        exitCode,
        stdout,
        stderr,
        ...(missingModule
          ? { message: "Motif Python package is not installed" }
          : {}),
      });
    });
    child.stdin?.on("error", () => {
      // EPIPE when the interpreter exits before reading stdin.
    });
    try {
      child.stdin?.end(stdin, "utf8");
    } catch {
      // The error event settles the promise when the process cannot start.
    }
  });
}

function asBuffer(chunk: Buffer | string): Buffer {
  return typeof chunk === "string" ? Buffer.from(chunk) : chunk;
}

function collect(chunks: Buffer[]): string {
  return Buffer.concat(chunks).toString("utf8");
}
