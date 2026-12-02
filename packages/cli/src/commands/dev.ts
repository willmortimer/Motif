import type { ChildProcess } from "node:child_process";
import { realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createGalleryServer } from "@motif/vite-plugin";

import { ExitCode } from "../exit-codes.ts";
import type { DevFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic } from "../protocol.ts";
import {
  findProjectRoot,
  resolveMotifRuntime,
  SERVICE_HOST,
  SERVICE_PORT,
} from "../python-bin.ts";
import {
  isMotifServiceHealthy,
  readMotifServiceHealth,
  spawnMotifService,
  waitForMotifServiceHealth,
} from "./serve.ts";

function resolveDevProjectRoot(flags: DevFlags): string {
  if (flags.root !== undefined) {
    return path.resolve(flags.root);
  }
  const discovered = findProjectRoot(process.cwd());
  if (discovered !== undefined) {
    return discovered;
  }
  return path.resolve(process.cwd());
}

/** Match Python Path.resolve() when comparing service health projectRoot. */
function canonicalPath(value: string): string {
  const resolved = path.resolve(value);
  try {
    return realpathSync(resolved);
  } catch {
    return resolved;
  }
}

async function waitForChildExit(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  await new Promise<void>((resolve) => {
    child.once("exit", () => {
      resolve();
    });
  });
}

async function stopStartedService(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return;
  }
  child.kill("SIGTERM");
  await waitForChildExit(child);
}

export async function runDev(flags: DevFlags): Promise<void> {
  const projectRoot = resolveDevProjectRoot(flags);
  const runtime = resolveMotifRuntime(projectRoot, {
    cliModuleDir: path.dirname(fileURLToPath(import.meta.url)),
  });
  if (runtime === undefined) {
    throw new CliError(
      "Motif runtime was not found. Set MOTIF_RUNTIME, install to ~/.local/share/motif/versions/<pin>/ (see scripts/install-motif.sh), or run the CLI from a Motif checkout.",
      ExitCode.Config,
    );
  }

  const servicePort = SERVICE_PORT;
  const serviceEndpoint = `${SERVICE_HOST}:${servicePort}`;
  let serviceChild: ChildProcess | undefined;
  let startedService = false;
  let serviceUrl: string;

  const health = await readMotifServiceHealth(servicePort);
  if (health !== undefined) {
    const sameProject =
      canonicalPath(health.projectRoot) === canonicalPath(projectRoot);
    const sameRuntime = health.runtimeVersion === runtime.version;
    if (!sameProject || !sameRuntime) {
      throw new CliError(
        `Motif service on ${serviceEndpoint} is bound to a different project or runtime (projectRoot=${health.projectRoot}, runtimeVersion=${health.runtimeVersion}; expected projectRoot=${projectRoot}, runtimeVersion=${runtime.version}). Stop that service before running motif dev for this project.`,
        ExitCode.Config,
      );
    }
    serviceUrl = `http://${serviceEndpoint}`;
    writeDiagnostic(`Motif service already running: ${serviceUrl}`);
  } else if (await isMotifServiceHealthy(servicePort)) {
    throw new CliError(
      `Motif service on ${serviceEndpoint} is healthy but did not report projectRoot/runtimeVersion. Stop that service before running motif dev.`,
      ExitCode.Config,
    );
  } else {
    const spawned = spawnMotifService({
      projectRoot,
      port: servicePort,
      stdio: ["ignore", "ignore", "pipe"],
    });
    serviceChild = spawned.child;
    serviceUrl = spawned.serviceUrl;
    startedService = true;

    serviceChild.stderr?.pipe(process.stderr);

    serviceChild.on("error", () => {
      // Errors surface during health wait or shutdown.
    });

    const ready = await waitForMotifServiceHealth(servicePort);
    if (!ready) {
      await stopStartedService(serviceChild);
      throw new CliError(
        `Motif service did not become healthy at ${serviceUrl}.`,
        ExitCode.Config,
      );
    }
  }

  let server: Awaited<ReturnType<typeof createGalleryServer>>;
  try {
    server = await createGalleryServer({
      root: projectRoot,
      ...(flags.host !== undefined ? { host: flags.host } : {}),
      ...(flags.port !== undefined ? { port: flags.port } : {}),
    });
  } catch (error) {
    if (startedService && serviceChild !== undefined) {
      await stopStartedService(serviceChild);
    }
    throw error;
  }

  writeDiagnostic(`Motif service: ${serviceUrl}`);
  writeDiagnostic(`Motif gallery: ${server.galleryUrl}`);

  let shuttingDown = false;
  const close = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    await server.close();
    if (serviceChild !== undefined && startedService && !serviceChild.killed) {
      serviceChild.kill("SIGTERM");
    }
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void close();
  });
  process.on("SIGTERM", () => {
    void close();
  });

  await new Promise<void>(() => {
    // Keep the dev server running until interrupted.
  });
}
