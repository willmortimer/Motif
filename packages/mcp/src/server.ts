import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { adoptViaService } from "./adopt.ts";
import {
  exportRecipeViaService,
  renderBoardViaService,
} from "./board-export.ts";
import { compareArtifacts } from "./compare.ts";
import { evaluateViaService } from "./evaluate.ts";
import {
  exportIdentityViaService,
  qualifyIdentityViaService,
} from "./identity-export.ts";
import { inspectArtifact } from "./inspect.ts";
import { listOrGetJobs } from "./jobs.ts";
import { listDesignsViaProject } from "./list.ts";
import { OBSERVATION_KINDS, observeDesign } from "./observe.ts";
import { qualifyArtifact } from "./qualify.ts";
import { getReconstructionReceipt } from "./reconstruction.ts";
import { reconstructViaService } from "./reconstruct.ts";
import { renderDesignViaService } from "./render.ts";
import { toolPayload } from "./service.ts";
import { validateArtifact } from "./validate.ts";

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
    "render_design",
    "Post design.render to the Motif service and return the receipt plus artifact ids",
    {
      selector: z.string(),
      format: z.string().default("svg"),
      optimize: z.boolean().optional(),
    },
    async (args) =>
      renderDesignViaService({
        ...(root !== undefined ? { root } : {}),
        selector: args.selector,
        format: args.format,
        ...(args.optimize !== undefined ? { optimize: args.optimize } : {}),
      }),
  );

  server.tool(
    "inspect_artifact",
    "Read an artifact by id or inspection outputs for a revision from the Motif service",
    {
      artifactId: z.string().optional(),
      revision: z.string().optional(),
    },
    async (args) =>
      inspectArtifact({
        ...(args.artifactId !== undefined ? { artifactId: args.artifactId } : {}),
        ...(args.revision !== undefined ? { revision: args.revision } : {}),
      }),
  );

  server.tool(
    "compare_artifacts",
    "Name two artifact ids for comparison. Does not invent a preference.",
    {
      leftArtifactId: z.string(),
      rightArtifactId: z.string(),
    },
    async (args) =>
      compareArtifacts({
        leftArtifactId: args.leftArtifactId,
        rightArtifactId: args.rightArtifactId,
      }),
  );

  server.tool(
    "validate_artifact",
    "Report diagnostics already stored on a Motif service receipt (no new validator)",
    {
      jobId: z.string().optional(),
      revision: z.string().optional(),
      artifactId: z.string().optional(),
    },
    async (args) =>
      validateArtifact({
        ...(args.jobId !== undefined ? { jobId: args.jobId } : {}),
        ...(args.revision !== undefined ? { revision: args.revision } : {}),
        ...(args.artifactId !== undefined ? { artifactId: args.artifactId } : {}),
      }),
  );

  server.tool(
    "qualify_artifact",
    "Qualify a stored artifact against a policy via POST /api/v1/qualify (loads bytes; not validate_artifact)",
    {
      artifactSha256: z.string(),
      policyId: z.string(),
      parameters: z.record(z.string(), z.unknown()).optional(),
    },
    async (args) =>
      qualifyArtifact({
        ...(root !== undefined ? { root } : {}),
        artifactSha256: args.artifactSha256,
        policyId: args.policyId,
        ...(args.parameters !== undefined ? { parameters: args.parameters } : {}),
      }),
  );

  server.tool(
    "render_board",
    "Render a Motif board via POST /api/v1/boards/render",
    {
      boardId: z.string(),
      design: z.string().optional(),
      designs: z.string().optional(),
    },
    async (args) =>
      renderBoardViaService({
        boardId: args.boardId,
        ...(args.design !== undefined ? { design: args.design } : {}),
        ...(args.designs !== undefined ? { designs: args.designs } : {}),
      }),
  );

  server.tool(
    "export_recipe",
    "Export a Motif recipe bundle via POST /api/v1/recipes/export",
    {
      recipe: z.string(),
      selector: z.string(),
    },
    async (args) =>
      exportRecipeViaService({
        ...(root !== undefined ? { root } : {}),
        recipe: args.recipe,
        selector: args.selector,
      }),
  );

  server.tool(
    "qualify_identity",
    "Qualify an identity definition for approved roles via POST /api/v1/identity/qualify",
    {
      identityId: z.string(),
      policyId: z.string(),
      parameters: z.record(z.string(), z.unknown()).optional(),
    },
    async (args) =>
      qualifyIdentityViaService({
        ...(root !== undefined ? { root } : {}),
        identityId: args.identityId,
        policyId: args.policyId,
        ...(args.parameters !== undefined ? { parameters: args.parameters } : {}),
      }),
  );

  server.tool(
    "export_identity",
    "Export approved identity role artifacts via POST /api/v1/identity/export",
    {
      identityId: z.string(),
      profile: z.string().optional(),
    },
    async (args) =>
      exportIdentityViaService({
        ...(root !== undefined ? { root } : {}),
        identityId: args.identityId,
        ...(args.profile !== undefined ? { profile: args.profile } : {}),
      }),
  );

  server.tool(
    "reconstruct",
    "Submit study.generate (reference path, optional component id). Does not adopt or write a design file.",
    {
      referencePath: z.string(),
      componentId: z.string().optional(),
    },
    async (args) =>
      reconstructViaService({
        ...(root !== undefined ? { root } : {}),
        referencePath: args.referencePath,
        ...(args.componentId !== undefined
          ? { componentId: args.componentId }
          : {}),
      }),
  );

  server.tool(
    "adopt",
    "Write an adopted design module via study.adopt. Requires an explicit destination.",
    {
      studyId: z.string(),
      candidateId: z.string(),
      destination: z.string(),
      expectedSourceDigest: z.string().optional(),
    },
    async (args) =>
      adoptViaService({
        studyId: args.studyId,
        candidateId: args.candidateId,
        destination: args.destination,
        ...(args.expectedSourceDigest !== undefined
          ? { expectedSourceDigest: args.expectedSourceDigest }
          : {}),
      }),
  );

  server.tool(
    "evaluate",
    "Run engineering/perceptual checks, store caller-supplied critique text, or POST evaluation.compare when rasters are present (no model provider)",
    {
      mode: z.enum(["engineering", "perceptual", "critique"]).optional(),
      revisionHash: z.string().optional(),
      subjectId: z.string().optional(),
      observation: z.record(z.string(), z.unknown()).optional(),
      observationA: z.record(z.string(), z.unknown()).optional(),
      observationB: z.record(z.string(), z.unknown()).optional(),
      summary: z.string().optional(),
      observationId: z.string().optional(),
      purpose: z.enum(["regression", "identity"]).optional(),
      alignment: z.string().optional(),
      background: z.string().optional(),
      renderer: z.string().optional(),
      left: z.array(z.array(z.array(z.number()))).optional(),
      right: z.array(z.array(z.array(z.number()))).optional(),
    },
    async (args) =>
      evaluateViaService({
        ...(root !== undefined ? { root } : {}),
        ...(args.mode !== undefined ? { mode: args.mode } : {}),
        ...(args.revisionHash !== undefined
          ? { revisionHash: args.revisionHash }
          : {}),
        ...(args.subjectId !== undefined ? { subjectId: args.subjectId } : {}),
        ...(args.observation !== undefined
          ? { observation: args.observation }
          : {}),
        ...(args.observationA !== undefined
          ? { observationA: args.observationA }
          : {}),
        ...(args.observationB !== undefined
          ? { observationB: args.observationB }
          : {}),
        ...(args.summary !== undefined ? { summary: args.summary } : {}),
        ...(args.observationId !== undefined
          ? { observationId: args.observationId }
          : {}),
        ...(args.purpose !== undefined ? { purpose: args.purpose } : {}),
        ...(args.alignment !== undefined ? { alignment: args.alignment } : {}),
        ...(args.background !== undefined
          ? { background: args.background }
          : {}),
        ...(args.renderer !== undefined ? { renderer: args.renderer } : {}),
        ...(args.left !== undefined ? { left: args.left } : {}),
        ...(args.right !== undefined ? { right: args.right } : {}),
      }),
  );

  server.tool(
    "jobs",
    "List Motif service jobs or read one job record by id",
    {
      jobId: z.string().optional(),
    },
    async (args) =>
      listOrGetJobs({
        ...(args.jobId !== undefined ? { jobId: args.jobId } : {}),
      }),
  );

  server.tool(
    "observe",
    "Return PNG bytes (base64 image content) plus artifact id for a revision observation kind",
    {
      kind: z.enum(OBSERVATION_KINDS),
      revision: z.string(),
    },
    async (args) =>
      observeDesign({
        kind: args.kind,
        revision: args.revision,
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
