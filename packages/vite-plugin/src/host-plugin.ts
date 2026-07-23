import path from "node:path";

import type { Plugin } from "vite";

import { loadMotifProject } from "./api.ts";
import { createMotifApiMiddleware } from "./middleware.ts";
import type { MotifPluginOptions } from "./plugin.ts";

export interface MotifHostPluginOptions extends MotifPluginOptions {
  /**
   * When true (default), do not override Vite `root` — the host app keeps ownership.
   */
  preserveHostRoot?: boolean;
}

/**
 * Explicit host Vite integration: mount Motif `/api/*` routes on an application Vite server.
 *
 * Motif never loads the host Vite config by default — this plugin is opt-in from the host.
 *
 * ```ts
 * // vite.config.ts
 * import { motifHostPlugin } from "@motif/vite-plugin";
 * export default { plugins: [motifHostPlugin({ root: process.cwd() })] };
 * ```
 */
export function motifHostPlugin(
  options: MotifHostPluginOptions = {},
): Plugin {
  let projectRoot = options.root ?? process.cwd();
  let projectPromise:
    | Promise<Awaited<ReturnType<typeof loadMotifProject>>>
    | undefined;
  let hostAliases: Record<string, string> = {};

  const getProject = async () => {
    if (!projectPromise) {
      projectPromise = loadMotifProject(projectRoot);
    }
    return projectPromise;
  };

  const invalidate = (server?: import("vite").ViteDevServer) => {
    projectPromise = undefined;
    server?.ws.send({
      type: "custom",
      event: "motif:designs-changed",
      data: {},
    });
  };

  return {
    name: "motif-host",
    async config() {
      try {
        const project = await getProject();
        hostAliases = { ...(project.config.hostIntegration?.aliases ?? {}) };
      } catch {
        hostAliases = {};
      }
      if (Object.keys(hostAliases).length === 0) {
        return {};
      }
      return {
        resolve: {
          alias: hostAliases,
        },
      };
    },
    configResolved(config) {
      if (!options.root) {
        projectRoot = config.root;
      }
    },
    configureServer(server) {
      server.middlewares.use(
        createMotifApiMiddleware({
          getProject,
          invalidate: () => invalidate(server),
        }),
      );

      server.watcher.add(projectRoot);
      server.watcher.on("change", (file) => {
        if (
          file.includes(`${path.sep}designs${path.sep}`) ||
          file.includes(".design.") ||
          file.includes(".board.") ||
          file.endsWith("motif.config.ts")
        ) {
          invalidate(server);
        }
      });
    },
  };
}
