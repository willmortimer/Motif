import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { canonicalJson, designRevisionHash, renderIdentityHash, revisionHash, sha256Hex } from "./index.ts";
import {
  ArtifactRefSchema,
  ConstructionGraphSchema,
  ConstructionNodeSchema,
  DesignRenderOutputSchema,
  DesignRevisionSchema,
  DiagnosticSchema,
  EvaluationRecordSchema,
  ExportManifestSchema,
  GeometryBoundsSchema,
  GeometryDocumentSchema,
  GeometryPathSchema,
  IdentityDefinitionSchema,
  InspectionReportSchema,
  JobRecordSchema,
  JobStateSchema,
  MeasurementCertaintySchema,
  MotifOperationSchema,
  OperationReceiptSchema,
  OperationRequestSchema,
  PathSegmentSchema,
  PointSchema,
  ReferenceAssetSchema,
  RenderProfileSchema,
  ResolvedDesignRevisionSchema,
  StudyDefinitionSchema,
  DesignRevisionIdentitySchema,
  RenderIdentitySchema,
  QualificationReceiptSchema,
  ProjectBindingSchema,
  SegmentFitReportSchema,
  RelationshipHypothesisDocumentSchema,
  OpticalReportSchema,
  OpticalStudySchema,
  VisualComparisonSchema,
  ConstructionDraftSchema,
  WordmarkSpacingSchema,
  RuntimeManifestSchema,
  ReferenceRecordSchema,
  ReferencePackSchema,
  ArtifactComparisonRequestSchema,
  ObservationRequestSchema,
  ObservationResultSchema,
  OpticalStudyRequestSchema,
  ServiceHealthSchema,
  StudyContactSheetSchema,
  DiscoveryReportSchema,
  IdentityRequirementsSchema,
} from "./schemas.ts";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/protocols");

const schemas: Record<string, z.ZodType> = {
  ArtifactRef: ArtifactRefSchema,
  ConstructionGraph: ConstructionGraphSchema,
  ConstructionNode: ConstructionNodeSchema,
  DesignRenderOutput: DesignRenderOutputSchema,
  DesignRevision: DesignRevisionSchema,
  Diagnostic: DiagnosticSchema,
  EvaluationRecord: EvaluationRecordSchema,
  ExportManifest: ExportManifestSchema,
  GeometryBounds: GeometryBoundsSchema,
  GeometryDocument: GeometryDocumentSchema,
  GeometryPath: GeometryPathSchema,
  IdentityDefinition: IdentityDefinitionSchema,
  InspectionReport: InspectionReportSchema,
  JobRecord: JobRecordSchema,
  JobState: JobStateSchema,
  MeasurementCertainty: MeasurementCertaintySchema,
  MotifOperation: MotifOperationSchema,
  OperationReceipt: OperationReceiptSchema,
  OperationRequest: OperationRequestSchema,
  PathSegment: PathSegmentSchema,
  Point: PointSchema,
  ReferenceAsset: ReferenceAssetSchema,
  RenderProfile: RenderProfileSchema,
  ResolvedDesignRevision: ResolvedDesignRevisionSchema,
  StudyDefinition: StudyDefinitionSchema,
  DesignRevisionIdentity: DesignRevisionIdentitySchema,
  RenderIdentity: RenderIdentitySchema,
  QualificationReceipt: QualificationReceiptSchema,
  ProjectBinding: ProjectBindingSchema,
  SegmentFitReport: SegmentFitReportSchema,
  RelationshipHypothesisDocument: RelationshipHypothesisDocumentSchema,
  OpticalReport: OpticalReportSchema,
  OpticalStudy: OpticalStudySchema,
  VisualComparison: VisualComparisonSchema,
  ConstructionDraft: ConstructionDraftSchema,
  WordmarkSpacing: WordmarkSpacingSchema,
  RuntimeManifest: RuntimeManifestSchema,
  ReferenceRecord: ReferenceRecordSchema,
  ReferencePack: ReferencePackSchema,
  ArtifactComparisonRequest: ArtifactComparisonRequestSchema,
  ObservationRequest: ObservationRequestSchema,
  ObservationResult: ObservationResultSchema,
  OpticalStudyRequest: OpticalStudyRequestSchema,
  ServiceHealth: ServiceHealthSchema,
  StudyContactSheet: StudyContactSheetSchema,
  DiscoveryReport: DiscoveryReportSchema,
  IdentityRequirements: IdentityRequirementsSchema,
};

describe("protocol fixtures", () => {
  const files = readdirSync(fixturesDir).filter((name) => name.endsWith(".json"));

  for (const file of files) {
    it(file, () => {
      const raw = JSON.parse(readFileSync(join(fixturesDir, file), "utf8")) as {
        contract: string;
        expectedHash: string;
        payload: unknown;
      };

      const schema = schemas[raw.contract];
      expect(schema, `unknown contract ${raw.contract}`).toBeDefined();
      schema!.parse(raw.payload);

      if (raw.expectedHash !== "UNSET") {
        const digest = sha256Hex(canonicalJson(raw.payload));
        expect(digest).toBe(raw.expectedHash);
      }
    });
  }
});

describe("revisionHash", () => {
  const base = {
    schemaVersion: 1 as const,
    projectId: "demo",
    designId: "mark",
    variantId: "default",
    sourceDigest: "0000000000000000000000000000000000000000000000000000000000000000",
    dependencyDigest: "1111111111111111111111111111111111111111111111111111111111111111",
    resolvedArgs: { stroke: 2 },
    renderProfileId: "svg-default",
  };

  it("is stable for identical inputs", () => {
    expect(revisionHash(base)).toBe(revisionHash({ ...base }));
  });

  it("changes when resolvedArgs change", () => {
    const changed = { ...base, resolvedArgs: { stroke: 3 } };
    expect(revisionHash(changed)).not.toBe(revisionHash(base));
  });

  it("changes when sourceDigest changes", () => {
    const changed = {
      ...base,
      sourceDigest: "2222222222222222222222222222222222222222222222222222222222222222",
    };
    expect(revisionHash(changed)).not.toBe(revisionHash(base));
  });
});

describe("designRevisionHash and renderIdentityHash", () => {
  const design = {
    schemaVersion: 1 as const,
    projectId: "demo",
    designId: "mark",
    variantId: "default",
    sourceDigest: "0000000000000000000000000000000000000000000000000000000000000000",
    dependencyDigest: "1111111111111111111111111111111111111111111111111111111111111111",
    assetDigest: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    resolvedArgs: { ink: "#111111" },
    seed: 1,
    time: 0,
    frame: 0,
  };
  const profile = {
    id: "svg-default",
    width: 256,
    height: 256,
    format: "svg",
    background: null,
    renderer: "motif-svg",
    rendererVersion: "0.50.0",
    pixelRatio: 1,
  };

  it("changes the design revision when a dependency digest changes and not when only the profile changes", () => {
    const revision = designRevisionHash(design);
    const imported = designRevisionHash({
      ...design,
      dependencyDigest: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    });
    expect(imported).not.toBe(revision);
    const rendered = renderIdentityHash({
      schemaVersion: 1,
      designRevision: revision,
      profile,
      fontDigests: [],
      output: { format: "svg" },
    });
    const wider = renderIdentityHash({
      schemaVersion: 1,
      designRevision: revision,
      profile: { ...profile, width: 512 },
      fontDigests: [],
      output: { format: "svg" },
    });
    expect(wider).not.toBe(rendered);
    expect(designRevisionHash(design)).toBe(revision);
  });
});
