import { spawn, type ChildProcess, type StdioOptions } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ExitCode } from "../exit-codes.ts";
import type { ServeFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic } from "../protocol.ts";
import {
  motifSvgPathForRuntime,
  pythonPathForRuntime,
  resolveMotifRuntime,
  resolvePython,
  serviceBaseUrl,
  SERVICE_HOST,
  SERVICE_PORT,
  workerPathForRuntime,
} from "../python-bin.ts";

export interface MotifServiceSpawn {
  child: ChildProcess;
  serviceUrl: string;
  host: string;
  port: number;
}

/** Full GET /api/v1/health body when the service reports the current contract. */
export interface MotifServiceHealth {
  ok: true;
  projectRoot: string;
  runtimeVersion: string;
  protocolVersion: 1;
  instanceId: string;
}

export async function readMotifServiceHealth(
  port: number = SERVICE_PORT,
): Promise<MotifServiceHealth | undefined> {
  try {
    const response = await fetch(`${serviceBaseUrl(port)}/api/v1/health`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) {
      return undefined;
    }
    const body = (await response.json()) as Record<string, unknown>;
    if (body.ok !== true) {
      return undefined;
    }
    if (typeof body.projectRoot !== "string") {
      return undefined;
    }
    if (typeof body.runtimeVersion !== "string") {
      return undefined;
    }
    if (body.protocolVersion !== 1) {
      return undefined;
    }
    if (typeof body.instanceId !== "string") {
      return undefined;
    }
    return {
      ok: true,
      projectRoot: body.projectRoot,
      runtimeVersion: body.runtimeVersion,
      protocolVersion: 1,
      instanceId: body.instanceId,
    };
  } catch {
    return undefined;
  }
}

export async function isMotifServiceHealthy(
  port: number = SERVICE_PORT,
): Promise<boolean> {
  try {
    const response = await fetch(`${serviceBaseUrl(port)}/api/v1/health`, {
      signal: AbortSignal.timeout(2_000),
    });
    if (!response.ok) {
      return false;
    }
    const body = (await response.json()) as { ok?: boolean };
    return body.ok === true;
  } catch {
    return false;
  }
}

export async function waitForMotifServiceHealth(
  port: number = SERVICE_PORT,
  timeoutMs: number = 30_000,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isMotifServiceHealthy(port)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

export function spawnMotifService(options: {
  projectRoot: string;
  host?: string;
  port?: number;
  stdio?: StdioOptions;
}): MotifServiceSpawn {
  const host = options.host ?? SERVICE_HOST;
  const port = options.port ?? SERVICE_PORT;
  const projectRoot = path.resolve(options.projectRoot);
  if (host !== SERVICE_HOST) {
    throw new CliError(
      `motif serve binds to ${SERVICE_HOST} only. Refusing host "${host}".`,
      ExitCode.Usage,
    );
  }
  const runtime = resolveMotifRuntime(projectRoot, {
    cliModuleDir: path.dirname(fileURLToPath(import.meta.url)),
  });
  if (runtime === undefined) {
    throw new CliError(
      "Motif runtime was not found. Set MOTIF_RUNTIME, install to ~/.local/share/motif/versions/<pin>/ (see scripts/install-motif.sh), or run the CLI from a Motif checkout. motif serve needs python -m motif_server.api.",
      ExitCode.Config,
    );
  }
  const marker = path.join(runtime.pythonDir, "motif_server", "__init__.py");
  if (!existsSync(marker)) {
    throw new CliError(
      `Motif Python package was not found under ${runtime.pythonDir}. motif serve needs python -m motif_server.api.`,
      ExitCode.Config,
    );
  }
  const pythonDir = runtime.pythonDir;
  const interpreter = resolvePython(runtime);
  const pythonPath = pythonPathForRuntime(runtime);
  const stdio = options.stdio ?? "inherit";
  const motifSvg = motifSvgPathForRuntime(runtime);
  const workerFromManifest = workerPathForRuntime(runtime);
  // Checkout-only fallback when the resolved runtime has no complete manifest worker.
  // Never prefer a checkout-relative worker when the manifest already names one.
  let workerPath = workerFromManifest;
  if (workerPath === undefined && runtime.source === "checkout") {
    const checkoutWorker = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../../packages/service/bin/worker.mjs",
    );
    if (existsSync(checkoutWorker)) {
      workerPath = checkoutWorker;
    }
  }

  const child = spawn(interpreter, ["-m", "motif_server.api"], {
    cwd: pythonDir,
    env: {
      ...process.env,
      PYTHONPATH: pythonPath,
      PYTHONDONTWRITEBYTECODE: "1",
      MOTIF_HOST: host,
      MOTIF_PORT: String(port),
      MOTIF_PROJECT_ROOT: projectRoot,
      MOTIF_RUNTIME: runtime.root,
      MOTIF_VERSION: runtime.version,
      ...(motifSvg !== undefined ? { MOTIF_SVG: motifSvg } : {}),
      ...(workerPath !== undefined ? { MOTIF_NODE_WORKER: workerPath } : {}),
    },
    stdio,
  });

  return {
    child,
    serviceUrl: serviceBaseUrl(port),
    host,
    port,
  };
}

export async function runServe(flags: ServeFlags): Promise<number> {
  const host = flags.host ?? SERVICE_HOST;
  const port = flags.port ?? SERVICE_PORT;
  const projectRoot = path.resolve(flags.root ?? process.cwd());
  const runtime = resolveMotifRuntime(projectRoot, {
    cliModuleDir: path.dirname(fileURLToPath(import.meta.url)),
  });

  const { child } = spawnMotifService({ projectRoot, host, port, stdio: "inherit" });

  writeDiagnostic(
    `Starting Motif service on http://${host}:${port} (runtime ${runtime?.source ?? "unknown"}:${runtime?.root ?? "unknown"}, version ${runtime?.version ?? "unknown"})`,
  );

  const code = await new Promise<number | null>((resolve, reject) => {
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "EACCES") {
        reject(
          new CliError(
            "Python is not available. motif serve needs python -m motif_server.api.",
            ExitCode.Config,
          ),
        );
        return;
      }
      reject(error);
    });
    child.on("close", (exitCode) => {
      resolve(exitCode);
    });
  });

  if (code === 0 || code === null) {
    return ExitCode.Ok;
  }
  throw new CliError(`motif serve exited with status ${code}`, ExitCode.Config);
}
