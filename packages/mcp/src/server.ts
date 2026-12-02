import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { adoptViaService } from "./adopt.ts";
import {
  exportRecipeViaService,
  renderBoardViaService,
} from "./board-export.ts";
import { compareArtifacts } from "./compare.ts";
import { discoverSummary } from "./discover.ts";
import { evaluateViaService } from "./evaluate.ts";
import {
  exportIdentityViaService,
  qualifyIdentityViaService,
} from "./identity-export.ts";
import { inspectArtifact } from "./inspect.ts";
import { listOrGetJobs } from "./jobs.ts";
import { listDesignsViaProject } from "./list.ts";
import {
  OBSERVATION_KINDS,
  observeDesign,
  observeViaSelector,
} from "./observe.ts";
import { opticalMeasure, opticalStudy } from "./optical.ts";
import { qualifyArtifact } from "./qualify.ts";
import { getReconstructionReceipt } from "./reconstruction.ts";
import { reconstructViaService } from "./reconstruct.ts";
import { readReferencePack } from "./references.ts";
import { renderDesignViaService } from "./render.ts";
import { segmentFitByReference } from "./segment-fit.ts";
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
    "Compare two stored artifacts by id via POST /api/v1/compare/artifacts. Rejects pixel/rgba/raster arrays. Does not invent a preference.",
    {
      leftArtifactId: z.string(),
      rightArtifactId: z.string(),
      purpose: z
        .enum(["regression", "identity", "reference-fidelity"])
        .optional(),
      alignment: z.enum(["canvas", "ink-bounds", "explicit"]).optional(),
      background: z.string().optional(),
      resolution: z.number().optional(),
      // Declared so presence is validated into the handler and rejected
      // before any HTTP request (Zod would otherwise strip unknown keys).
      pixels: z.unknown().optional(),
      rgba: z.unknown().optional(),
      raster: z.unknown().optional(),
      left: z.unknown().optional(),
      right: z.unknown().optional(),
    },
    async (args) =>
      compareArtifacts({
        ...(root !== undefined ? { root } : {}),
        leftArtifactId: args.leftArtifactId,
        rightArtifactId: args.rightArtifactId,
        ...(args.purpose !== undefined ? { purpose: args.purpose } : {}),
        ...(args.alignment !== undefined ? { alignment: args.alignment } : {}),
        ...(args.background !== undefined
          ? { background: args.background }
          : {}),
        ...(args.resolution !== undefined
          ? { resolution: args.resolution }
          : {}),
        ...(args.pixels !== undefined ? { pixels: args.pixels } : {}),
        ...(args.rgba !== undefined ? { rgba: args.rgba } : {}),
        ...(args.raster !== undefined ? { raster: args.raster } : {}),
        ...(args.left !== undefined ? { left: args.left } : {}),
        ...(args.right !== undefined ? { right: args.right } : {}),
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
    "Run engineering/perceptual checks or store caller-supplied critique text. Does not accept raster/RGBA arrays — use compare_artifacts.",
    {
      mode: z.enum(["engineering", "perceptual", "critique"]).optional(),
      revisionHash: z.string().optional(),
      subjectId: z.string().optional(),
      observation: z.record(z.string(), z.unknown()).optional(),
      observationA: z.record(z.string(), z.unknown()).optional(),
      observationB: z.record(z.string(), z.unknown()).optional(),
      summary: z.string().optional(),
      observationId: z.string().optional(),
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
    "observe_by_selector",
    "Generate an observation for a design selector via POST /api/v1/observations/generate (may return observation_render_required)",
    {
      selector: z.string(),
      kind: z.enum(OBSERVATION_KINDS),
      width: z.number(),
    },
    async (args) =>
      observeViaSelector({
        ...(root !== undefined ? { root } : {}),
        selector: args.selector,
        kind: args.kind,
        width: args.width,
      }),
  );

  server.tool(
    "reference_pack",
    "Read a Motif reference pack via POST /api/v1/references/pack",
    {
      path: z.string(),
    },
    async (args) =>
      readReferencePack({
        ...(root !== undefined ? { root } : {}),
        path: args.path,
      }),
  );

  server.tool(
    "discover_summary",
    "Return a project discover inventory when a discover HTTP route exists; otherwise points at motif discover --json",
    {},
    async () =>
      discoverSummary({
        ...(root !== undefined ? { root } : {}),
      }),
  );

  server.tool(
    "segment_fit",
    "Fit geometric segments for a reference contour via POST /api/v1/segment-fit. Accepts referenceId and contourId only — no nested RGBA/point arrays.",
    {
      referenceId: z.string(),
      contourId: z.string(),
      points: z.unknown().optional(),
      pixels: z.unknown().optional(),
      rgba: z.unknown().optional(),
    },
    async (args) =>
      segmentFitByReference({
        ...(root !== undefined ? { root } : {}),
        referenceId: args.referenceId,
        contourId: args.contourId,
        ...(args.points !== undefined ? { points: args.points } : {}),
        ...(args.pixels !== undefined ? { pixels: args.pixels } : {}),
        ...(args.rgba !== undefined ? { rgba: args.rgba } : {}),
      }),
  );

  server.tool(
    "optical_measure",
    "Measure optical properties of a stored PNG artifact via POST /api/v1/optical/measure",
    {
      artifactSha256: z.string(),
      analysisMode: z
        .enum(["alpha", "luminance", "color-region", "named-component"])
        .optional(),
      background: z.string().optional(),
    },
    async (args) =>
      opticalMeasure({
        ...(root !== undefined ? { root } : {}),
        artifactSha256: args.artifactSha256,
        ...(args.analysisMode !== undefined
          ? { analysisMode: args.analysisMode }
          : {}),
        ...(args.background !== undefined
          ? { background: args.background }
          : {}),
      }),
  );

  server.tool(
    "optical_study",
    "Run an optical parameter study via POST /api/v1/optical/study",
    {
      designId: z.string(),
      parameter: z.string(),
      stops: z.array(z.number()).optional(),
    },
    async (args) =>
      opticalStudy({
        ...(root !== undefined ? { root } : {}),
        designId: args.designId,
        parameter: args.parameter,
        ...(args.stops !== undefined ? { stops: args.stops } : {}),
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

/** Registered Motif MCP tool names (sorted). For list/smoke tests. */
export function listMotifMcpToolNames(
  options: { root?: string } = {},
): string[] {
  const server = createMotifMcpServer(options);
  const registered = (
    server as unknown as { _registeredTools: Record<string, unknown> }
  )._registeredTools;
  return Object.keys(registered).sort();
}

export async function startMotifMcpServer(
  options: { root?: string } = {},
): Promise<void> {
  const server = createMotifMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
