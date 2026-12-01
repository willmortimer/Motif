import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { canonicalJson, sha256Hex } from "./index.ts";
import {
  ArtifactRefSchema,
  ConstructionGraphSchema,
  ConstructionNodeSchema,
  DesignRevisionSchema,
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
  StudyDefinitionSchema,
} from "./schemas.ts";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/protocols");

const schemas: Record<string, z.ZodType> = {
  ArtifactRef: ArtifactRefSchema,
  ConstructionGraph: ConstructionGraphSchema,
  ConstructionNode: ConstructionNodeSchema,
  DesignRevision: DesignRevisionSchema,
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
  StudyDefinition: StudyDefinitionSchema,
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