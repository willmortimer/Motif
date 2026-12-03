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
    renderIdentity: z.string().optional(),
    assetDigest: z.string().optional(),
    seed: z.number().optional(),
    time: z.number().optional(),
    frame: z.number().optional(),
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
    renderIdentity: z.string().optional(),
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
  "identity.qualify",
  "study.render-board",
  "recipe.preview",
  "recipe.export",
  "reference.segment-fit",
  "relationship.infer",
  "optical.measure",
  "optical.study",
  "evaluation.compare",
  "reference.register",
  "reference.list",
  "reference.pack",
  "observation.generate",
  "discover.inventory",
  "palette.extract",
  "study.contact-sheet",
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

export const ComparisonPurposeSchema = z.enum([
  "regression",
  "identity",
  "reference-fidelity",
]);

export const EvaluationRecordSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    subjectId: z.string(),
    area: z.enum(["engineering", "perceptual", "creative", "fidelity", "comparative"]),
    gate: z.boolean(),
    summary: z.string(),
    purpose: ComparisonPurposeSchema.optional(),
  })
  .strict();

export const SpanKindSchema = z.enum([
  "line",
  "circular-arc",
  "ellipse-arc",
  "quadratic",
  "cubic",
]);

export const SpanHypothesisSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    kind: SpanKindSchema,
    parameters: z.record(z.string(), z.unknown()),
    residual: z.number(),
    parameterCount: z.number().int().nonnegative(),
    selectionLoss: z.number(),
    certainty: MeasurementCertaintySchema,
  })
  .strict();

export const SegmentSpanSchema = z
  .object({
    id: z.string(),
    start: z.number(),
    end: z.number(),
    hypotheses: z.array(SpanHypothesisSchema).min(1),
  })
  .strict();

export const SegmentFitReportSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    contourId: z.string(),
    spans: z.array(SegmentSpanSchema),
    diagnostics: z.array(z.string()),
  })
  .strict();

export const RelationshipKindSchema = z.enum([
  "concentric",
  "equal-thickness",
  "parallel",
  "radial-symmetry",
  "bilateral-symmetry",
  "tangency",
  "modular-spacing",
  "repetition",
]);

export const RelationshipHypothesisSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    kind: RelationshipKindSchema,
    participants: z.array(z.string()),
    parameters: z.record(z.string(), z.unknown()),
    residual: z.number(),
    adopted: z.literal(false),
  })
  .strict();

export const RelationshipHypothesisDocumentSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    hypotheses: z.array(RelationshipHypothesisSchema),
  })
  .strict();

export const OpticalMeasurementNameSchema = z.enum([
  "ink-centroid",
  "mass-quadrants",
  "stroke-weight",
  "gap-width",
  "overshoot",
  "small-size-survival",
]);

export const OpticalMeasurementSchema = z
  .object({
    name: OpticalMeasurementNameSchema,
    value: z.number().nullable(),
    unit: z.string(),
    certainty: MeasurementCertaintySchema,
    detail: z.record(z.string(), z.unknown()),
  })
  .strict();

export const OpticalReportSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    artifactSha256: z.string(),
    measurements: z.array(OpticalMeasurementSchema),
  })
  .strict();

export const OpticalStudyStopSchema = z
  .object({
    parameter: z.string(),
    value: z.unknown(),
    artifactSha256: z.string(),
    measurements: z.array(OpticalMeasurementSchema),
  })
  .strict();

export const OpticalStudySchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    designId: z.string(),
    parameter: z.string(),
    stops: z.array(OpticalStudyStopSchema),
    selector: z.string().optional(),
    contactSheetArtifactId: z.string().nullable().optional(),
  })
  .strict();

export const OpticalStudyRequestSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    selector: z.string(),
    parameter: z.string(),
    stops: z.array(z.number()),
    size: z.number().int().positive(),
  })
  .strict();

export const ServiceHealthSchema = z
  .object({
    ok: z.literal(true),
    projectRoot: z.string(),
    runtimeVersion: z.string(),
    protocolVersion: z.literal(1),
    instanceId: z.string(),
  })
  .strict();

export const ObservationResultSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    selector: z.string(),
    kind: z.enum([
      "artwork",
      "construction",
      "contours",
      "actual-size",
      "boundary-difference",
      "evaluation-board",
    ]),
    width: z.number().int().positive(),
    height: z.number().int().positive().optional(),
    artifactSha256: z.string(),
    sourceArtifactSha256: z.string().optional(),
    revisionHash: z.string(),
    measurements: z.array(OpticalMeasurementSchema),
  })
  .strict();

export const StudyContactSheetSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    selector: z.string(),
    parameter: z.string(),
    contactSheetArtifactId: z.string(),
    stops: z.array(OpticalStudyStopSchema),
  })
  .strict();

export const VisualMetricsSchema = z
  .object({
    iou: z.number(),
    chamfer: z.number(),
    hausdorff: z.number(),
    componentDelta: z.number(),
    holeDelta: z.number(),
    alphaDifference: z.number(),
    colorDifference: z.number(),
    ssim: z.number(),
  })
  .strict();

export const VisualComparisonSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    purpose: ComparisonPurposeSchema,
    alignment: z.string(),
    width: z.number().positive(),
    height: z.number().positive(),
    background: z.string(),
    renderer: z.string(),
    leftSha256: z.string(),
    rightSha256: z.string(),
    metrics: VisualMetricsSchema,
    failed: z.boolean(),
  })
  .strict();

export const ConstructionDraftSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    designId: z.string(),
    variantId: z.string(),
    stack: z.array(z.record(z.string(), z.unknown())).min(1),
    index: z.number().int().nonnegative(),
  })
  .strict();

export const WordmarkPairOffsetSchema = z
  .object({
    left: z.string(),
    right: z.string(),
    offset: z.number(),
  })
  .strict();

export const WordmarkAxisSampleSchema = z
  .object({
    axis: z.string(),
    value: z.number(),
  })
  .strict();

export const WordmarkSpacingSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    fontId: z.string(),
    text: z.string(),
    pairOffsets: z.array(WordmarkPairOffsetSchema),
    sidebearings: z.record(z.string(), z.number()),
    weightOffset: z.number(),
    axisSamples: z.array(WordmarkAxisSampleSchema),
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

export const RenderIdentityProfileSchema = z
  .object({
    id: z.string(),
    width: z.number().positive(),
    height: z.number().positive(),
    format: z.string(),
    background: z.string().nullable(),
    renderer: z.string(),
    rendererVersion: z.string(),
    pixelRatio: z.number().positive(),
  })
  .strict();

export const DesignRevisionIdentitySchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    projectId: z.string(),
    designId: z.string(),
    variantId: z.string(),
    sourceDigest: z.string(),
    dependencyDigest: z.string(),
    assetDigest: z.string(),
    resolvedArgs: z.record(z.string(), z.unknown()),
    seed: z.number(),
    time: z.number(),
    frame: z.number(),
  })
  .strict();

export const RenderIdentitySchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    designRevision: z.string(),
    profile: RenderIdentityProfileSchema,
    fontDigests: z.array(z.string()),
    output: z.record(z.string(), z.unknown()),
  })
  .strict();

export const QualificationMeasurementSchema = z
  .object({
    name: z.string(),
    value: z.number().nullable(),
    unit: z.string(),
    certainty: MeasurementCertaintySchema,
    method: z.string(),
  })
  .strict();

export const QualificationReceiptSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    policyId: z.string(),
    artifactSha256: z.string(),
    passed: z.boolean(),
    missing: z.array(z.string()),
    measurements: z.array(QualificationMeasurementSchema),
    diagnostics: z.array(DiagnosticSchema),
  })
  .strict();

export const AnalysisModeSchema = z.enum([
  "alpha",
  "luminance",
  "color-region",
  "named-component",
]);

export const RuntimeManifestSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    version: z.string(),
    python: z.string(),
    motifSvg: z.string(),
    gallery: z.string(),
    nodeRoot: z.string(),
    worker: z.string(),
    sourceCommit: z.string(),
    componentVersions: z.record(z.string(), z.string()),
  })
  .strict();

export const ReferenceRoleSchema = z.enum([
  "symbol",
  "horizontal-lockup",
  "app-icon",
  "splash-screen",
  "aesthetic-inspiration",
  "context",
  "other",
]);

export const ReferenceImportanceSchema = z.enum(["primary", "supporting", "advisory"]);

export const ReferenceRecordSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    sha256: z.string(),
    mediaType: z.string(),
    role: ReferenceRoleSchema,
    importance: ReferenceImportanceSchema,
    group: z.string(),
    description: z.string(),
    packId: z.string().nullable(),
    kind: z.enum(["original", "crop", "mask", "trace"]),
  })
  .strict();

export const ReferencePackEntrySchema = z
  .object({
    id: z.string(),
    file: z.string(),
    role: ReferenceRoleSchema,
    importance: ReferenceImportanceSchema,
    preserve: z.array(z.string()),
  })
  .strict();

export const ReferencePackSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    id: z.string(),
    identity: z.string(),
    brief: z.string(),
    references: z.array(ReferencePackEntrySchema),
  })
  .strict();

export const ArtifactComparisonRequestSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    leftArtifactId: z.string(),
    rightArtifactId: z.string(),
    purpose: ComparisonPurposeSchema,
    alignment: z.enum(["canvas", "ink-bounds", "explicit"]),
    background: z.string(),
    resolution: z.number().int().positive(),
  })
  .strict();

export const ObservationRequestSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    selector: z.string(),
    kind: z.enum([
      "artwork",
      "construction",
      "contours",
      "actual-size",
      "boundary-difference",
      "evaluation-board",
    ]),
    width: z.number().int().positive(),
  })
  .strict();

export const PaletteKindSchema = z.enum(["source", "observed", "proposed"]);

export const PaletteColorSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    kind: PaletteKindSchema,
    name: z.string(),
    original: z.string(),
    normalized: z.string(),
    provenance: z.string(),
  })
  .strict();

export const DiscoveryReportSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    projectRoot: z.string(),
    hostRoot: z.string().optional(),
    readOnly: z.literal(true),
    assets: z.array(z.string()),
    colors: z.array(PaletteColorSchema),
  })
  .strict();

export const IdentityRequirementRoleSchema = z.enum([
  "symbol",
  "horizontal-lockup",
  "vertical-lockup",
  "menu-bar",
  "favicon",
  "app-icon",
  "splash",
  "hardware-mark",
]);

export const IdentityRequirementsSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    identityId: z.string(),
    rows: z.array(
      z
        .object({
          role: IdentityRequirementRoleSchema,
          selector: z.string().nullable(),
          present: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();

export const ProjectBindingSchema = z
  .object({
    schemaVersion: schemaVersionLiteral,
    projectRoot: z.string(),
    allowlist: z.array(z.string()),
    requireLoopback: z.boolean(),
    mutationRequiresSession: z.boolean(),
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
export type ComparisonPurpose = z.infer<typeof ComparisonPurposeSchema>;
export type EvaluationRecord = z.infer<typeof EvaluationRecordSchema>;
export type SpanHypothesis = z.infer<typeof SpanHypothesisSchema>;
export type SegmentSpan = z.infer<typeof SegmentSpanSchema>;
export type SegmentFitReport = z.infer<typeof SegmentFitReportSchema>;
export type RelationshipHypothesis = z.infer<typeof RelationshipHypothesisSchema>;
export type RelationshipHypothesisDocument = z.infer<typeof RelationshipHypothesisDocumentSchema>;
export type OpticalMeasurement = z.infer<typeof OpticalMeasurementSchema>;
export type OpticalReport = z.infer<typeof OpticalReportSchema>;
export type OpticalStudy = z.infer<typeof OpticalStudySchema>;
export type OpticalStudyRequest = z.infer<typeof OpticalStudyRequestSchema>;
export type ServiceHealth = z.infer<typeof ServiceHealthSchema>;
export type ObservationResult = z.infer<typeof ObservationResultSchema>;
export type StudyContactSheet = z.infer<typeof StudyContactSheetSchema>;
export type VisualComparison = z.infer<typeof VisualComparisonSchema>;
export type ConstructionDraft = z.infer<typeof ConstructionDraftSchema>;
export type WordmarkSpacing = z.infer<typeof WordmarkSpacingSchema>;
export type IdentityDefinition = z.infer<typeof IdentityDefinitionSchema>;
export type ExportManifest = z.infer<typeof ExportManifestSchema>;
export type JobState = z.infer<typeof JobStateSchema>;
export type JobRecord = z.infer<typeof JobRecordSchema>;
export type DesignRevisionIdentity = z.infer<typeof DesignRevisionIdentitySchema>;
export type RenderIdentity = z.infer<typeof RenderIdentitySchema>;
export type QualificationReceipt = z.infer<typeof QualificationReceiptSchema>;
export type ProjectBinding = z.infer<typeof ProjectBindingSchema>;
export type AnalysisMode = z.infer<typeof AnalysisModeSchema>;
export type RuntimeManifest = z.infer<typeof RuntimeManifestSchema>;
export type ReferenceRecord = z.infer<typeof ReferenceRecordSchema>;
export type ReferencePack = z.infer<typeof ReferencePackSchema>;
export type ArtifactComparisonRequest = z.infer<typeof ArtifactComparisonRequestSchema>;
export type ObservationRequest = z.infer<typeof ObservationRequestSchema>;
export type PaletteColor = z.infer<typeof PaletteColorSchema>;
export type DiscoveryReport = z.infer<typeof DiscoveryReportSchema>;
export type IdentityRequirements = z.infer<typeof IdentityRequirementsSchema>;