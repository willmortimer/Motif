import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { listDesignsViaProject } from "./list.ts";
import { OBSERVATION_KINDS, observeDesign } from "./observe.ts";
import { getReconstructionReceipt } from "./reconstruction.ts";
import { toolPayload } from "./service.ts";

export function createMotifMcpServer(options: { root?: string } = {}): McpServer {
  const root = options.root;
  const server = new McpServer({
    name: "motif",
    version: "0.0.0",
  });

  server.tool(
    "list_designs",
    "List Motif designs and boards from the project (via @motif/project loadProject)",
    {
      tag: z.string().optional(),
      status: z.string().optional(),
    },
    async (args) => {
      try {
        const result = await listDesignsViaProject({
          ...(root !== undefined ? { root } : {}),
          ...(args.tag !== undefined ? { tag: args.tag } : {}),
          ...(args.status !== undefined ? { status: args.status } : {}),
        });
        return toolPayload(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return toolPayload({ ok: false, error: message }, true);
      }
    },
  );

  server.tool(
    "observe",
    "Return a structured observation reference {kind, artifactId} from the Motif service (no PNG bytes)",
    {
      kind: z.enum(OBSERVATION_KINDS),
      selector: z.string().optional(),
      jobId: z.string().optional(),
    },
    async (args) =>
      observeDesign({
        kind: args.kind,
        ...(args.selector !== undefined ? { selector: args.selector } : {}),
        ...(args.jobId !== undefined ? { jobId: args.jobId } : {}),
      }),
  );

  server.tool(
    "get_reconstruction_receipt",
    "Read a study.generate reconstruction receipt from the Motif service",
    {
      studyId: z.string(),
    },
    async (args) => getReconstructionReceipt({ studyId: args.studyId }),
  );

  return server;
}

export async function startMotifMcpServer(
  options: { root?: string } = {},
): Promise<void> {
  const server = createMotifMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
