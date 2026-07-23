import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { runBoard } from "./commands/board.ts";
import { runDiff } from "./commands/diff.ts";
import { runExport } from "./commands/export.ts";
import { runInspect } from "./commands/inspect.ts";
import { runList } from "./commands/list.ts";
import { runRender } from "./commands/render.ts";
import { runValidate } from "./commands/validate.ts";

function textResult(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function createMotifMcpServer(options: { root?: string } = {}): McpServer {
  const root = options.root;
  const server = new McpServer({
    name: "motif",
    version: "0.0.0",
  });

  server.tool(
    "list_designs",
    "List Motif designs, variants, and boards",
    {
      tag: z.string().optional(),
      status: z.string().optional(),
    },
    async (args) =>
      textResult(
        await runList(
          {
            json: true,
            root,
            tag: args.tag,
            status: args.status,
          },
          { emit: false },
        ),
      ),
  );

  server.tool(
    "get_design_schema",
    "Inspect a design or variant (include args schema)",
    { selector: z.string() },
    async (args) =>
      textResult(
        await runInspect(
          {
            json: true,
            root,
            selector: args.selector,
            schema: true,
          },
          { emit: false },
        ),
      ),
  );

  server.tool(
    "render_design",
    "Render a Motif selector to SVG/PNG/WebP/JPEG/AVIF",
    {
      selector: z.string(),
      format: z.string().default("svg"),
      optimize: z.boolean().optional(),
    },
    async (args) => {
      const formats = args.format
        .split(",")
        .map((part) => part.trim()) as Array<
        "svg" | "png" | "webp" | "jpeg" | "avif"
      >;
      return textResult(
        await runRender(
          {
            json: true,
            root,
            selector: args.selector,
            formats,
            out: undefined,
            optimize: args.optimize ?? false,
          },
          { emit: false },
        ),
      );
    },
  );

  server.tool(
    "render_board",
    "Render a Motif board (built-in or project)",
    {
      boardId: z.string(),
      design: z.string().optional(),
      designs: z.string().optional(),
    },
    async (args) =>
      textResult(
        await runBoard(
          {
            json: true,
            root,
            boardId: args.boardId,
            design: args.design,
            designs: args.designs?.split(",").map((part) => part.trim()),
            formats: ["svg"],
            out: undefined,
          },
          { emit: false },
        ),
      ),
  );

  server.tool(
    "inspect_artifact",
    "Inspect design metadata and rendered SVG artifact signals",
    { selector: z.string() },
    async (args) =>
      textResult(
        await runInspect(
          {
            json: true,
            root,
            selector: args.selector,
            schema: false,
          },
          { emit: false },
        ),
      ),
  );

  server.tool(
    "compare_artifacts",
    "Diff two Motif selectors (bounds|pixel|alpha)",
    {
      left: z.string(),
      right: z.string(),
      mode: z.enum(["bounds", "pixel", "alpha"]).default("bounds"),
    },
    async (args) =>
      textResult(
        await runDiff(
          {
            json: true,
            root,
            left: args.left,
            right: args.right,
            mode: args.mode,
            againstBaseline: false,
          },
          { emit: false },
        ),
      ),
  );

  server.tool(
    "validate_artifact",
    "Validate a Motif selector against vector safety policies",
    { selector: z.string() },
    async (args) =>
      textResult(
        await runValidate(
          {
            json: true,
            root,
            selector: args.selector,
          },
          { emit: false },
        ),
      ),
  );

  server.tool(
    "export_recipe",
    "Run a Motif production export recipe",
    {
      recipe: z.string(),
      selector: z.string(),
    },
    async (args) =>
      textResult(
        await runExport(
          {
            json: true,
            root,
            recipe: args.recipe,
            selector: args.selector,
            design: undefined,
            variant: undefined,
          },
          { emit: false },
        ),
      ),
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
