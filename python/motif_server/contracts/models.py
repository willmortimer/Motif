from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field

SchemaVersion = Literal[1]

MotifOperation = Literal[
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
]

MeasurementCertainty = Literal["exact", "tolerance", "raster", "inferred", "unavailable"]

JobState = Literal["queued", "running", "succeeded", "failed", "cancelled"]

RenderFormat = Literal["svg", "png", "webp", "jpeg", "avif"]

FillRule = Literal["nonzero", "evenodd"]

ReferenceAssetKind = Literal[
    "generated-concept",
    "existing-artwork",
    "style",
    "technical",
    "product-context",
    "rejected",
]

EvaluationArea = Literal["engineering", "perceptual", "creative", "fidelity", "comparative"]

ComparisonPurpose = Literal["regression", "identity", "reference-fidelity"]

SpanKind = Literal["line", "circular-arc", "ellipse-arc", "quadratic", "cubic"]

RelationshipKind = Literal[
    "concentric",
    "equal-thickness",
    "parallel",
    "radial-symmetry",
    "bilateral-symmetry",
    "tangency",
    "modular-spacing",
    "repetition",
]

OpticalMeasurementName = Literal[
    "ink-centroid",
    "mass-quadrants",
    "stroke-weight",
    "gap-width",
    "overshoot",
    "small-size-survival",
]

CacheDisposition = Literal["hit", "miss", "uncacheable"]

Point = tuple[float, float]


class _StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class MoveSegment(_StrictModel):
    type: Literal["move"]
    to: Point


class LineSegment(_StrictModel):
    type: Literal["line"]
    to: Point


class QuadraticSegment(_StrictModel):
    type: Literal["quadratic"]
    control: Point
    to: Point


class CubicSegment(_StrictModel):
    type: Literal["cubic"]
    control1: Point
    control2: Point
    to: Point


class ArcSegment(_StrictModel):
    type: Literal["arc"]
    radii: Point
    rotation: float
    largeArc: bool
    sweep: bool
    to: Point


class CloseSegment(_StrictModel):
    type: Literal["close"]


PathSegment = Annotated[
    MoveSegment
    | LineSegment
    | QuadraticSegment
    | CubicSegment
    | ArcSegment
    | CloseSegment,
    Field(discriminator="type"),
]


class GeometryPath(_StrictModel):
    id: str
    segments: list[PathSegment]
    fillRule: FillRule


class GeometryBounds(_StrictModel):
    x: float
    y: float
    width: float
    height: float


class GeometryDocument(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    paths: list[GeometryPath]
    bounds: GeometryBounds


class ArtifactRef(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    sha256: str
    mediaType: str
    bytes: int = Field(ge=0)


class DesignRevision(_StrictModel):
    schemaVersion: SchemaVersion
    projectId: str
    designId: str
    variantId: str
    sourceHash: str
    args: dict[str, Any]


DiagnosticSeverity = Literal["info", "warning", "error"]


class Diagnostic(_StrictModel):
    schemaVersion: SchemaVersion
    severity: DiagnosticSeverity
    code: str
    message: str


class ResolvedDesignRevision(_StrictModel):
    schemaVersion: SchemaVersion
    projectId: str
    designId: str
    variantId: str
    sourceDigest: str
    dependencyDigest: str
    resolvedArgs: dict[str, Any]
    renderProfileId: str
    revisionHash: str
    renderIdentity: str | None = None
    assetDigest: str | None = None
    seed: float | None = None
    time: float | None = None
    frame: float | None = None


class DesignRenderOutput(_StrictModel):
    schemaVersion: SchemaVersion
    artwork: ArtifactRef
    construction: ArtifactRef | None = None
    geometry: ArtifactRef | None = None
    inspection: ArtifactRef | None = None
    revisionHash: str
    renderIdentity: str | None = None
    diagnostics: list[Diagnostic]
    renderer: str
    rendererVersion: str

    def model_dump(self, **kwargs: Any) -> dict[str, Any]:
        kwargs.setdefault("exclude_none", True)
        return super().model_dump(**kwargs)

    def model_dump_json(self, **kwargs: Any) -> str:
        kwargs.setdefault("exclude_none", True)
        return super().model_dump_json(**kwargs)


class RenderProfile(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    width: float = Field(gt=0)
    height: float = Field(gt=0)
    format: RenderFormat
    background: str | None
    renderer: str
    rendererVersion: str


class OperationRequest(_StrictModel):
    schemaVersion: SchemaVersion
    projectId: str
    operation: MotifOperation
    inputs: list[str]
    parameters: dict[str, Any]
    profile: RenderProfile


class OperationReceipt(_StrictModel):
    schemaVersion: SchemaVersion
    operation: MotifOperation
    requestHash: str
    cache: CacheDisposition
    inputs: list[ArtifactRef]
    outputs: list[ArtifactRef]
    implementation: str
    timingsMs: dict[str, float]
    diagnostics: list[str]


class ConstructionNode(_StrictModel):
    id: str
    kind: str
    children: list[str]
    parameters: dict[str, float | str | bool]


class ConstructionGraph(_StrictModel):
    schemaVersion: SchemaVersion
    nodes: list[ConstructionNode]
    relationships: list[str]


class InspectionMeasurement(_StrictModel):
    name: str
    value: float | None
    unit: str
    certainty: MeasurementCertainty


class InspectionReport(_StrictModel):
    schemaVersion: SchemaVersion
    artifactId: str
    measurements: list[InspectionMeasurement]
    diagnostics: list[str]


class ReferenceAsset(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    kind: ReferenceAssetKind
    sha256: str
    mediaType: str
    title: str


class StudyDefinition(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    designId: str
    parameter: str
    values: list[Any]


class EvaluationRecord(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    subjectId: str
    area: EvaluationArea
    gate: bool
    summary: str
    purpose: ComparisonPurpose | None = None


class IdentityThemes(_StrictModel):
    default: str
    available: list[str]


class IdentityDefinition(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    title: str
    marks: dict[str, str]
    wordmarks: dict[str, str]
    lockups: dict[str, str]
    themes: IdentityThemes
    contexts: dict[str, str]
    exportProfiles: dict[str, str]


class ExportManifest(_StrictModel):
    schemaVersion: SchemaVersion
    identityId: str
    profile: str
    files: list[ArtifactRef]


class JobRecord(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    operation: MotifOperation
    state: JobState
    diagnostics: list[str]


class RenderIdentityProfile(_StrictModel):
    id: str
    width: float = Field(gt=0)
    height: float = Field(gt=0)
    format: str
    background: str | None
    renderer: str
    rendererVersion: str
    pixelRatio: float = Field(gt=0)


class DesignRevisionIdentity(_StrictModel):
    schemaVersion: SchemaVersion
    projectId: str
    designId: str
    variantId: str
    sourceDigest: str
    dependencyDigest: str
    assetDigest: str
    resolvedArgs: dict[str, Any]
    seed: float
    time: float
    frame: float


class RenderIdentity(_StrictModel):
    schemaVersion: SchemaVersion
    designRevision: str
    profile: RenderIdentityProfile
    fontDigests: list[str]
    output: dict[str, Any]


class QualificationMeasurement(_StrictModel):
    name: str
    value: float | None
    unit: str
    certainty: MeasurementCertainty
    method: str


class QualificationReceipt(_StrictModel):
    schemaVersion: SchemaVersion
    policyId: str
    artifactSha256: str
    passed: bool
    missing: list[str]
    measurements: list[QualificationMeasurement]
    diagnostics: list[Diagnostic]


class SpanHypothesis(_StrictModel):
    schemaVersion: SchemaVersion
    kind: SpanKind
    parameters: dict[str, Any]
    residual: float
    parameterCount: int = Field(ge=0)
    selectionLoss: float
    certainty: MeasurementCertainty


class SegmentSpan(_StrictModel):
    id: str
    start: float
    end: float
    hypotheses: list[SpanHypothesis] = Field(min_length=1)


class SegmentFitReport(_StrictModel):
    schemaVersion: SchemaVersion
    contourId: str
    spans: list[SegmentSpan]
    diagnostics: list[str]


class RelationshipHypothesis(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    kind: RelationshipKind
    participants: list[str]
    parameters: dict[str, Any]
    residual: float
    adopted: Literal[False]


class RelationshipHypothesisDocument(_StrictModel):
    schemaVersion: SchemaVersion
    hypotheses: list[RelationshipHypothesis]


class OpticalMeasurement(_StrictModel):
    name: OpticalMeasurementName
    value: float | None
    unit: str
    certainty: MeasurementCertainty
    detail: dict[str, Any]


class OpticalReport(_StrictModel):
    schemaVersion: SchemaVersion
    artifactSha256: str
    measurements: list[OpticalMeasurement]


class OpticalStudyStop(_StrictModel):
    parameter: str
    value: Any
    artifactSha256: str
    measurements: list[OpticalMeasurement]


class OpticalStudy(_StrictModel):
    schemaVersion: SchemaVersion
    designId: str
    parameter: str
    stops: list[OpticalStudyStop]
    selector: str | None = None
    contactSheetArtifactId: str | None = None


class OpticalStudyRequest(_StrictModel):
    schemaVersion: SchemaVersion
    selector: str
    parameter: str
    stops: list[float]
    size: int = Field(gt=0)


class ServiceHealth(_StrictModel):
    ok: Literal[True]
    projectRoot: str
    runtimeVersion: str
    protocolVersion: Literal[1]
    instanceId: str


class ObservationResult(_StrictModel):
    schemaVersion: SchemaVersion
    selector: str
    kind: Literal[
        "artwork",
        "construction",
        "contours",
        "actual-size",
        "boundary-difference",
        "evaluation-board",
    ]
    width: int = Field(gt=0)
    height: int | None = Field(default=None, gt=0)
    artifactSha256: str
    sourceArtifactSha256: str | None = None
    revisionHash: str
    measurements: list[OpticalMeasurement]


class StudyContactSheet(_StrictModel):
    schemaVersion: SchemaVersion
    selector: str
    parameter: str
    contactSheetArtifactId: str
    stops: list[OpticalStudyStop]


class VisualMetrics(_StrictModel):
    iou: float
    chamfer: float
    hausdorff: float
    componentDelta: float
    holeDelta: float
    alphaDifference: float
    colorDifference: float
    ssim: float


class VisualComparison(_StrictModel):
    schemaVersion: SchemaVersion
    purpose: ComparisonPurpose
    alignment: str
    width: float = Field(gt=0)
    height: float = Field(gt=0)
    background: str
    renderer: str
    leftSha256: str
    rightSha256: str
    metrics: VisualMetrics
    failed: bool


class ConstructionDraft(_StrictModel):
    schemaVersion: SchemaVersion
    designId: str
    variantId: str
    stack: list[dict[str, Any]] = Field(min_length=1)
    index: int = Field(ge=0)


class WordmarkPairOffset(_StrictModel):
    left: str
    right: str
    offset: float


class WordmarkAxisSample(_StrictModel):
    axis: str
    value: float


class WordmarkSpacing(_StrictModel):
    schemaVersion: SchemaVersion
    fontId: str
    text: str
    pairOffsets: list[WordmarkPairOffset]
    sidebearings: dict[str, float]
    weightOffset: float
    axisSamples: list[WordmarkAxisSample]


AnalysisMode = Literal["alpha", "luminance", "color-region", "named-component"]
ReferenceRole = Literal[
    "symbol",
    "horizontal-lockup",
    "app-icon",
    "splash-screen",
    "aesthetic-inspiration",
    "context",
    "other",
]
ReferenceImportance = Literal["primary", "supporting", "advisory"]
ReferenceKind = Literal["original", "crop", "mask", "trace"]
PaletteKind = Literal["source", "observed", "proposed"]
IdentityRequirementRole = Literal[
    "symbol",
    "horizontal-lockup",
    "vertical-lockup",
    "menu-bar",
    "favicon",
    "app-icon",
    "splash",
    "hardware-mark",
]
ObservationKind = Literal[
    "artwork",
    "construction",
    "contours",
    "actual-size",
    "boundary-difference",
    "evaluation-board",
]
ComparisonAlignment = Literal["canvas", "ink-bounds", "explicit"]


class RuntimeManifest(_StrictModel):
    schemaVersion: SchemaVersion
    version: str
    python: str
    motifSvg: str
    gallery: str
    nodeRoot: str
    worker: str
    sourceCommit: str
    componentVersions: dict[str, str]


class ReferenceRecord(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    sha256: str
    mediaType: str
    role: ReferenceRole
    importance: ReferenceImportance
    group: str
    description: str
    packId: str | None
    kind: ReferenceKind


class ReferencePackEntry(_StrictModel):
    id: str
    file: str
    role: ReferenceRole
    importance: ReferenceImportance
    preserve: list[str]


class ReferencePack(_StrictModel):
    schemaVersion: SchemaVersion
    id: str
    identity: str
    brief: str
    references: list[ReferencePackEntry]


class ArtifactComparisonRequest(_StrictModel):
    schemaVersion: SchemaVersion
    leftArtifactId: str
    rightArtifactId: str
    purpose: ComparisonPurpose
    alignment: ComparisonAlignment
    background: str
    resolution: int = Field(gt=0)


class ObservationRequest(_StrictModel):
    schemaVersion: SchemaVersion
    selector: str
    kind: ObservationKind
    width: int = Field(gt=0)


class PaletteColor(_StrictModel):
    schemaVersion: SchemaVersion
    kind: PaletteKind
    name: str
    original: str
    normalized: str
    provenance: str


class DiscoveryReport(_StrictModel):
    schemaVersion: SchemaVersion
    projectRoot: str
    hostRoot: str | None = None
    readOnly: Literal[True]
    assets: list[str]
    colors: list[PaletteColor]


class IdentityRequirementRow(_StrictModel):
    role: IdentityRequirementRole
    selector: str | None
    present: bool


class IdentityRequirements(_StrictModel):
    schemaVersion: SchemaVersion
    identityId: str
    rows: list[IdentityRequirementRow]


class ProjectBinding(_StrictModel):
    schemaVersion: SchemaVersion
    projectRoot: str
    allowlist: list[str]
    requireLoopback: bool
    mutationRequiresSession: bool