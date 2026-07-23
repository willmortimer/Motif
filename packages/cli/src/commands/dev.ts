import { createGalleryServer } from "@motif/vite-plugin";

import type { DevFlags } from "../parse-argv.ts";
import { writeDiagnostic } from "../protocol.ts";

export async function runDev(flags: DevFlags): Promise<void> {
  const server = await createGalleryServer({
    ...(flags.root !== undefined ? { root: flags.root } : {}),
    ...(flags.host !== undefined ? { host: flags.host } : {}),
    ...(flags.port !== undefined ? { port: flags.port } : {}),
  });

  writeDiagnostic(`Motif gallery: ${server.galleryUrl}`);
  writeDiagnostic(
    `Render surface example: ${server.galleryUrl}/render/hello/Primary`,
  );

  const close = async () => {
    await server.close();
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
