import { spawn } from "node:child_process";
import { Buffer } from "node:buffer";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const STORE_TIMEOUT_MS = 30_000;
const OBJECT_PATH = /^objects\/sha256\/([0-9a-f]{2})\/([0-9a-f]{64})$/;

export class CacheStoreError extends Error {
  readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "CacheStoreError";
    this.code = code;
  }
}

export type StoreCall =
  | { readonly kind: "unavailable" }
  | { readonly kind: "ok"; readonly body: Record<string, unknown> };

type SpawnResult =
  | {
      readonly kind: "spawn-error";
      readonly error: NodeJS.ErrnoException;
      readonly stdout: string;
      readonly stderr: string;
    }
  | {
      readonly kind: "completed";
      readonly exitCode: number | null;
      readonly stdout: string;
      readonly stderr: string;
      readonly timedOut: boolean;
    };

/**
 * Talk to `python -m motif_server.persistence`.
 *
 * Interpreter order: `MOTIF_PYTHON`, `<repo>/python/.venv/bin/python`, then
 * `python3`. The repo root is the nearest ancestor of this package that
 * contains `python/motif_server`. A missing interpreter or a module that
 * cannot be imported is unavailable. Node never opens SQLite.
 */
export async function callPersistence(
  command: "put" | "get" | "migrate",
  request: Record<string, unknown>,
): Promise<StoreCall> {
  const repoRoot = findRepoRoot(path.dirname(fileURLToPath(import.meta.url)));
  if (repoRoot === undefined) {
    return { kind: "unavailable" };
  }
  const pythonDir = path.join(repoRoot, "python");
  const interpreter = resolveInterpreter(repoRoot);
  const result = await runProcess(
    interpreter,
    pythonDir,
    command,
    JSON.stringify(request),
  );
  return interpret(result);
}

export function assertObjectPath(relativePath: string, hash: string): void {
  const match = OBJECT_PATH.exec(relativePath);
  const prefix = match?.[1];
  const digest = match?.[2];
  if (
    prefix === undefined ||
    digest === undefined ||
    digest !== hash ||
    prefix !== hash.slice(0, 2)
  ) {
    throw new CacheStoreError(
      "artifact path does not match its sha256",
      "hash_mismatch",
    );
  }
}

function findRepoRoot(startDir: string): string | undefined {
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

function resolveInterpreter(repoRoot: string): string {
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

function runProcess(
  interpreter: string,
  pythonDir: string,
  command: "put" | "get" | "migrate",
  body: string,
): Promise<SpawnResult> {
  return new Promise((resolve) => {
    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let settled = false;
    const existingPythonPath = process.env.PYTHONPATH;
    const pythonPath =
      existingPythonPath === undefined || existingPythonPath.length === 0
        ? pythonDir
        : `${pythonDir}${path.delimiter}${existingPythonPath}`;
    const child = spawn(interpreter, ["-m", "motif_server.persistence", command], {
      cwd: pythonDir,
      env: {
        ...process.env,
        PYTHONPATH: pythonPath,
        PYTHONDONTWRITEBYTECODE: "1",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const finish = (result: SpawnResult): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish({
        kind: "completed",
        exitCode: null,
        stdout: collect(stdoutChunks),
        stderr: collect(stderrChunks),
        timedOut: true,
      });
    }, STORE_TIMEOUT_MS);

    child.stdout?.on("data", (chunk: Buffer | string) => {
      stdoutChunks.push(asBuffer(chunk));
    });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      stderrChunks.push(asBuffer(chunk));
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      finish({
        kind: "spawn-error",
        error,
        stdout: collect(stdoutChunks),
        stderr: collect(stderrChunks),
      });
    });
    child.on("close", (exitCode) => {
      finish({
        kind: "completed",
        exitCode,
        stdout: collect(stdoutChunks),
        stderr: collect(stderrChunks),
        timedOut: false,
      });
    });
    child.stdin?.on("error", () => {
      // EPIPE when the interpreter exits before reading the request.
    });
    try {
      child.stdin?.end(body, "utf8");
    } catch {
      // The error event settles the promise when the process cannot start.
    }
  });
}

function interpret(result: SpawnResult): StoreCall {
  if (result.kind === "spawn-error") {
    const code = result.error.code;
    if (code === "ENOENT" || code === "EACCES" || code === "ENOTDIR") {
      return { kind: "unavailable" };
    }
    throw new CacheStoreError(result.error.message, "spawn");
  }
  if (result.timedOut) {
    throw new CacheStoreError("cache store timed out", "timeout");
  }

  const stdout = result.stdout.trim();
  if (stdout === "") {
    if (isModuleStartupFailure(result.stderr)) {
      return { kind: "unavailable" };
    }
    const detail = result.stderr.trim();
    throw new CacheStoreError(
      detail.length > 0 ? truncate(detail) : "cache store produced no output",
      "protocol",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    if (isModuleStartupFailure(result.stderr) || isModuleStartupFailure(stdout)) {
      return { kind: "unavailable" };
    }
    throw new CacheStoreError("cache store returned non-JSON output", "protocol");
  }
  if (!isRecord(parsed) || typeof parsed.ok !== "boolean") {
    throw new CacheStoreError("cache store returned an invalid response", "protocol");
  }
  if (parsed.ok !== true) {
    const message = typeof parsed.error === "string" ? parsed.error : "cache store request failed";
    const code = typeof parsed.code === "string" ? parsed.code : "error";
    throw new CacheStoreError(message, code);
  }
  if (result.exitCode !== 0) {
    throw new CacheStoreError("cache store failed after an ok response", "protocol");
  }
  return { kind: "ok", body: parsed };
}

function isModuleStartupFailure(text: string): boolean {
  return (
    text.includes("ModuleNotFoundError") ||
    (text.includes("No module named") && text.includes("motif_server"))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asBuffer(chunk: Buffer | string): Buffer {
  return typeof chunk === "string" ? Buffer.from(chunk) : chunk;
}

function collect(chunks: Buffer[]): string {
  return Buffer.concat(chunks).toString("utf8");
}

function truncate(text: string): string {
  return text.length > 500 ? `${text.slice(0, 500)}…` : text;
}
