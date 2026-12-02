import type { ChildProcess } from "node:child_process";
import path from "node:path";

import { createGalleryServer } from "@motif/vite-plugin";

import { ExitCode } from "../exit-codes.ts";
import type { DevFlags } from "../parse-argv.ts";
import { CliError, writeDiagnostic } from "../protocol.ts";
import { SERVICE_PORT } from "../python-bin.ts";
import {
  isMotifServiceHealthy,
  spawnMotifService,
  waitForMotifServiceHealth,
} from "./serve.ts";

export async function runDev(flags: DevFlags): Promise<void> {
  const projectRoot = path.resolve(flags.root ?? process.cwd());
  const servicePort = SERVICE_PORT;
  let serviceChild: ChildProcess | undefined;
  let startedService = false;
  let serviceUrl: string;

  if (await isMotifServiceHealthy(servicePort)) {
    serviceUrl = `http://127.0.0.1:${servicePort}`;
    writeDiagnostic(`Motif service already running: ${serviceUrl}`);
  } else {
    const spawned = spawnMotifService({
      projectRoot,
      port: servicePort,
      stdio: "ignore",
    });
    serviceChild = spawned.child;
    serviceUrl = spawned.serviceUrl;
    startedService = true;

    serviceChild.on("error", () => {
      // Errors surface during health wait or shutdown.
    });

    const ready = await waitForMotifServiceHealth(servicePort);
    if (!ready) {
      serviceChild.kill("SIGTERM");
      throw new CliError(
        `Motif service did not become healthy at ${serviceUrl}.`,
        ExitCode.Config,
      );
    }
  }

  const server = await createGalleryServer({
    ...(flags.root !== undefined ? { root: flags.root } : {}),
    ...(flags.host !== undefined ? { host: flags.host } : {}),
    ...(flags.port !== undefined ? { port: flags.port } : {}),
  });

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
