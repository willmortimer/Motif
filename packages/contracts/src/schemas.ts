import { z } from "zod";

export const schemaVersionLiteral = z.literal(1);

export const PointSchema = z.tuple([z.number(), z.number()]);

export const PathSegmentSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("move"),
      to: PointSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("line"),
      to: PointSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("quadratic"),
      control: PointSchema,
      to: PointSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("cubic"),
      control1: PointSchema,
      control2: PointSchema,
      to: PointSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("arc"),
      radii: PointSchema,
      rotation: z.number(),
      largeArc: z.boolean(),
      sweep: z.boolean(),
      to: PointSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal("close"),
    })
    .strict(),
]);

export const GeometryPathSchema = z
  .object({
    id: z.string(),
    segments: z.array(PathSegmentSchema),
    fillRule: z.enum(["nonzero", "evenodd"]),
  })
  .strict();

export const GeometryBoundsSchema = z
  .object({
    x: z.number(),
    y: z.number(),
    width: z.number(),
    height: z.number(),
  })
  .strict();

export const GeometryDocumentSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    paths: z.array(GeometryPathSchema),
    bounds: GeometryBoundsSchema,
  })
  .strict();

export const ArtifactRefSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    sha256: z.string(),
    mediaType: z.string(),
    bytes: z.number().int().nonnegative(),
  })
  .strict();

export const DesignRevisionSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    projectId: z.string(),
    designId: z.string(),
    variantId: z.string(),
    sourceHash: z.string(),
    args: z.record(z.string(), z.unknown()),
  })
  .strict();

export const DiagnosticSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    severity: z.enum(["info", "warning", "error"]),
    code: z.string(),
    message: z.string(),
  })
  .strict();

export const ResolvedDesignRevisionSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    projectId: z.string(),
    designId: z.string(),
    variantId: z.string(),
    sourceDigest: z.string(),
    dependencyDigest: z.string(),
    resolvedArgs: z.record(z.string(), z.unknown()),
    renderProfileId: z.string(),
    revisionHash: z.string(),
  })
  .strict();

export const DesignRenderOutputSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    artwork: ArtifactRefSchema,
    construction: ArtifactRefSchema.optional(),
    geometry: ArtifactRefSchema.optional(),
    inspection: ArtifactRefSchema.optional(),
    revisionHash: z.string(),
    diagnostics: z.array(DiagnosticSchema),
    renderer: z.string(),
    rendererVersion: z.string(),
  })
  .strict();

export const RenderProfileSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    width: z.number().positive(),
    height: z.number().positive(),
    format: z.enum(["svg", "png", "webp", "jpeg", "avif"]),
    background: z.string().nullable(),
    renderer: z.string(),
    rendererVersion: z.string(),
  })
  .strict();

export const MotifOperationSchema = z.enum([
  "design.render",
  "board.render",
  "svg.inspect",
  "svg.normalize",
  "geometry.measure",
  "geometry.fit",
  "reference.segment",
  "reference.trace",
  "study.generate",
  "evaluation.record",
  "artifact.qualify",
  "identity.export",
]);

export const OperationRequestSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    projectId: z.string(),
    operation: MotifOperationSchema,
    inputs: z.array(z.string()),
    parameters: z.record(z.string(), z.unknown()),
    profile: RenderProfileSchema,
  })
  .strict();

export const OperationReceiptSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    operation: MotifOperationSchema,
    requestHash: z.string(),
    cache: z.enum(["hit", "miss", "uncacheable"]),
    inputs: z.array(ArtifactRefSchema),
    outputs: z.array(ArtifactRefSchema),
    implementation: z.string(),
    timingsMs: z.record(z.string(), z.number()),
    diagnostics: z.array(z.string()),
  })
  .strict();

export const ConstructionNodeSchema = z
  .object({
    id: z.string(),
    kind: z.string(),
    children: z.array(z.string()),
    parameters: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  })
  .strict();

export const ConstructionGraphSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    nodes: z.array(ConstructionNodeSchema),
    relationships: z.array(z.string()),
  })
  .strict();

export const MeasurementCertaintySchema = z.enum([
  "exact",
  "tolerance",
  "raster",
  "inferred",
  "unavailable",
]);

export const InspectionReportSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    artifactId: z.string(),
    measurements: z.array(
      z
        .object({
          name: z.string(),
          value: z.number().nullable(),
          unit: z.string(),
          certainty: MeasurementCertaintySchema,
        })
        .strict(),
    ),
    diagnostics: z.array(z.string()),
  })
  .strict();

export const ReferenceAssetSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    kind: z.enum([
      "generated-concept",
      "existing-artwork",
      "style",
      "technical",
      "product-context",
      "rejected",
    ]),
    sha256: z.string(),
    mediaType: z.string(),
    title: z.string(),
  })
  .strict();

export const StudyDefinitionSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    designId: z.string(),
    parameter: z.string(),
    values: z.array(z.unknown()),
  })
  .strict();

export const EvaluationRecordSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    subjectId: z.string(),
    area: z.enum(["engineering", "perceptual", "creative"]),
    gate: z.boolean(),
    summary: z.string(),
  })
  .strict();

export const IdentityDefinitionSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    title: z.string(),
    marks: z.record(z.string(), z.string()),
    wordmarks: z.record(z.string(), z.string()),
    lockups: z.record(z.string(), z.string()),
    themes: z
      .object({
        default: z.string(),
        available: z.array(z.string()),
      })
      .strict(),
    contexts: z.record(z.string(), z.string()),
    exportProfiles: z.record(z.string(), z.string()),
  })
  .strict();

export const ExportManifestSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    identityId: z.string(),
    profile: z.string(),
    files: z.array(ArtifactRefSchema),
  })
  .strict();

export const JobStateSchema = z.enum(["queued", "running", "succeeded", "failed", "cancelled"]);

export const JobRecordSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    operation: MotifOperationSchema,
    state: JobStateSchema,
    diagnostics: z.array(z.string()),
  })
  .strict();

export type Point = z.infer<typeof PointSchema>;
export type PathSegment = z.infer<typeof PathSegmentSchema>;
export type GeometryPath = z.infer<typeof GeometryPathSchema>;
export type GeometryBounds = z.infer<typeof GeometryBoundsSchema>;
export type GeometryDocument = z.infer<typeof GeometryDocumentSchema>;
export type ArtifactRef = z.infer<typeof ArtifactRefSchema>;
export type DesignRevision = z.infer<typeof DesignRevisionSchema>;
export type Diagnostic = z.infer<typeof DiagnosticSchema>;
export type ResolvedDesignRevision = z.infer<typeof ResolvedDesignRevisionSchema>;
export type DesignRenderOutput = z.infer<typeof DesignRenderOutputSchema>;
export type RenderProfile = z.infer<typeof RenderProfileSchema>;
export type MotifOperation = z.infer<typeof MotifOperationSchema>;
export type OperationRequest = z.infer<typeof OperationRequestSchema>;
export type OperationReceipt = z.infer<typeof OperationReceiptSchema>;
export type ConstructionNode = z.infer<typeof ConstructionNodeSchema>;
export type ConstructionGraph = z.infer<typeof ConstructionGraphSchema>;
export type MeasurementCertainty = z.infer<typeof MeasurementCertaintySchema>;
export type InspectionReport = z.infer<typeof InspectionReportSchema>;
export type ReferenceAsset = z.infer<typeof ReferenceAssetSchema>;
export type StudyDefinition = z.infer<typeof StudyDefinitionSchema>;
export type EvaluationRecord = z.infer<typeof EvaluationRecordSchema>;
export type IdentityDefinition = z.infer<typeof IdentityDefinitionSchema>;
export type ExportManifest = z.infer<typeof ExportManifestSchema>;
export type JobState = z.infer<typeof JobStateSchema>;
export type JobRecord = z.infer<typeof JobRecordSchema>;