import { spawn } from "node:child_process";
import { Buffer } from "node:buffer";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SERVICE_HOST = "127.0.0.1";
export const SERVICE_PORT = 4781;

export function serviceBaseUrl(port: number = SERVICE_PORT): string {
  return `http://${SERVICE_HOST}:${port}`;
}

/**
 * Interpreter order matches `packages/cache/src/python-client.ts`:
 * `MOTIF_PYTHON`, `<repo>/python/.venv/bin/python`, then `python3`.
 */
export function findRepoRoot(startDir: string): string | undefined {
  let current = startDir;
  for (;;) {
    const marker = path.join(current, "python", "motif_server", "__init__.py");
    if (existsSync(marker)) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return undefined;
    }
    current = parent;
  }
}

export function resolvePython(repoRoot: string): string {
  const configured = process.env.MOTIF_PYTHON;
  if (configured !== undefined && configured.length > 0) {
    return configured;
  }
  const venvPython = path.join(repoRoot, "python", ".venv", "bin", "python");
  if (existsSync(venvPython)) {
    return venvPython;
  }
  return "python3";
}

export function repoRootFromHere(): string | undefined {
  return findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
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
  const repoRoot = repoRootFromHere();
  if (repoRoot === undefined) {
    return {
      kind: "unavailable",
      exitCode: null,
      stdout: "",
      stderr: "",
      message: "Motif Python package was not found",
    };
  }
  const pythonDir = path.join(repoRoot, "python");
  const interpreter = resolvePython(repoRoot);
  const existingPythonPath = process.env.PYTHONPATH;
  const pythonPath =
    existingPythonPath === undefined || existingPythonPath.length === 0
      ? pythonDir
      : `${pythonDir}${path.delimiter}${existingPythonPath}`;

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
