import { useEffect, useMemo, useRef, useState } from "react";
import { Tabs } from "@motif/ui";

import { buildSelector, renderSvgUrl } from "../api.ts";
import { ArtboardViewport, defaultViewBox } from "../artboard/index.ts";
import type { ArtboardOverlayAnchor } from "../artboard/ArtboardViewport.tsx";
import type { WorldRect } from "../artboard/types.ts";
import { Layout } from "../components/Layout.tsx";
import {
  ActualSizeToggle,
  BackgroundToggle,
} from "../components/PreviewControls.tsx";
import { ConstructPanel } from "../design-workspace/ConstructPanel.tsx";
import { DesignMetadataPanel } from "../design-workspace/DesignMetadataPanel.tsx";
import { EvaluatePanel } from "../design-workspace/EvaluatePanel.tsx";
import {
  inkBoundsToWorldRect,
  overlaysFromInspectionGeometry,
  type InspectionGeometryOverlay,
} from "../design-workspace/geometry-overlays.ts";
import { InspectPanel } from "../design-workspace/InspectPanel.tsx";
import { exposedArgs, resolvedArgs } from "../design-workspace/args.ts";
import { buildParameterHandleOverlays } from "../design-workspace/parameter-handle-overlays.tsx";
import { designPath, renderPath } from "../router.ts";
import {
  buildDesignRenderRequest,
  fetchArtifactObjectUrl,
  fetchConstructionGraph,
  fetchServiceHealth,
  PARAM_RENDER_DEBOUNCE_MS,
  pickConstructionArtifactSha256,
  pickRevisionHashFromJob,
  pickSvgArtifactSha256,
  submitDesignRender,
  type ServiceHealth,
  waitForJob,
} from "../service-render.ts";
import { useGalleryViewport, type DesignWorkspaceTab } from "../store.ts";
import type { GalleryConstructionGraph, GalleryDesign, PreviewOptions } from "../types.ts";

interface DesignDetailPageProps {
  design: GalleryDesign;
  variantId: string;
  projectRoot: string;
  preview: PreviewOptions;
  onPreviewChange: (next: PreviewOptions) => void;
}

const WORKSPACE_TABS: ReadonlyArray<{ id: DesignWorkspaceTab; label: string }> =
  [
    { id: "design", label: "Design" },
    { id: "construct", label: "Construct" },
    { id: "inspect", label: "Inspect" },
    { id: "evaluate", label: "Evaluate" },
  ];

export function DesignDetailPage({
  design,
  variantId,
  projectRoot,
  preview,
  onPreviewChange,
}: DesignDetailPageProps) {
  const variant = design.variants.find((entry) => entry.id === variantId);
  const title = variant?.title ?? variantId;
  const viewBox =
    design.canvas.viewBox ??
    defaultViewBox(design.canvas.width, design.canvas.height);

  const workspaceTab = useGalleryViewport((state) => state.workspaceTab);
  const setWorkspaceTab = useGalleryViewport((state) => state.setWorkspaceTab);
  const selectedNodeId = useGalleryViewport(
    (state) => state.selectedConstructionNodeId,
  );
  const constructionIsolated = useGalleryViewport(
    (state) => state.constructionIsolated,
  );
  const selector = buildSelector(design.id, variantId);
  const argOverrides = useGalleryViewport((state) =>
    state.argOverridesBySelector[selector],
  );

  const baseArgs = useMemo(
    () => exposedArgs(design, variant),
    [design, variant],
  );
  const renderArgs = useMemo(
    () => resolvedArgs(baseArgs, argOverrides),
    [baseArgs, argOverrides],
  );

  const staticRenderSrc = useMemo(
    () => renderSvgUrl(design.id, variantId),
    [design.id, variantId],
  );

  const [artworkSrc, setArtworkSrc] = useState(staticRenderSrc);
  const [renderConstruction, setRenderConstruction] = useState<
    GalleryConstructionGraph | undefined
  >(undefined);
  const [inspectionGeometry, setInspectionGeometry] = useState<
    InspectionGeometryOverlay | undefined
  >(undefined);
  const [serviceHealth, setServiceHealth] = useState<ServiceHealth>("unknown");
  const [paramRenderPending, setParamRenderPending] = useState(false);
  const [revisionHash, setRevisionHash] = useState<string | null>(null);
  const renderGenerationRef = useRef(0);
  const objectUrlRef = useRef<string | undefined>(undefined);

  const applyRenderGeneration = (generation: number) => {
    if (generation !== renderGenerationRef.current) {
      return false;
    }
    return true;
  };

  const hasParamOverrides = Boolean(
    argOverrides && Object.keys(argOverrides).length > 0,
  );

  useEffect(() => {
    let cancelled = false;
    void fetchServiceHealth().then((health) => {
      if (!cancelled) {
        setServiceHealth(health);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasParamOverrides) {
      return;
    }
    let cancelled = false;
    void fetchServiceHealth().then((health) => {
      if (!cancelled) {
        setServiceHealth(health);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hasParamOverrides]);

  useEffect(() => {
    setArtworkSrc(staticRenderSrc);
    setRenderConstruction(undefined);
    setRevisionHash(null);
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = undefined;
    }
  }, [staticRenderSrc]);

  useEffect(() => {
    if (serviceHealth !== "ok") {
      if (!hasParamOverrides) {
        setParamRenderPending(false);
      }
      return;
    }

    const generation = ++renderGenerationRef.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void (async () => {
        if (hasParamOverrides) {
          setParamRenderPending(true);
        }
        try {
          const jobId = await submitDesignRender(
            buildDesignRenderRequest({
              projectRoot,
              design,
              variantId,
              resolvedArgs: renderArgs,
            }),
          );
          const job = await waitForJob(jobId, controller.signal);
          if (!applyRenderGeneration(generation)) {
            return;
          }
          if (job.state !== "succeeded") {
            if (applyRenderGeneration(generation)) {
              setRenderConstruction(undefined);
              setRevisionHash(null);
            }
            return;
          }
          const hash = pickRevisionHashFromJob(job);
          if (applyRenderGeneration(generation)) {
            setRevisionHash(hash ?? null);
          }
          const constructionSha = pickConstructionArtifactSha256(job);
          if (constructionSha) {
            const graph = await fetchConstructionGraph(
              constructionSha,
              controller.signal,
            );
            if (applyRenderGeneration(generation)) {
              setRenderConstruction(graph);
            }
          } else if (applyRenderGeneration(generation)) {
            setRenderConstruction(undefined);
          }
          if (!hasParamOverrides) {
            return;
          }
          const digest = pickSvgArtifactSha256(job);
          if (!digest) {
            return;
          }
          const objectUrl = await fetchArtifactObjectUrl(digest, controller.signal);
          if (!applyRenderGeneration(generation)) {
            URL.revokeObjectURL(objectUrl);
            return;
          }
          if (objectUrlRef.current) {
            URL.revokeObjectURL(objectUrlRef.current);
          }
          objectUrlRef.current = objectUrl;
          setArtworkSrc(objectUrl);
        } catch (error) {
          if (
            error instanceof DOMException &&
            error.name === "AbortError"
          ) {
            return;
          }
          if (!applyRenderGeneration(generation)) {
            return;
          }
          setRenderConstruction(undefined);
        } finally {
          if (applyRenderGeneration(generation)) {
            setParamRenderPending(false);
          }
        }
      })();
    }, PARAM_RENDER_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    design,
    hasParamOverrides,
    projectRoot,
    renderArgs,
    serviceHealth,
    variantId,
  ]);

  useEffect(
    () => () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    },
    [],
  );

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) {
      return undefined;
    }
    return renderConstruction?.nodes.find((node) => node.id === selectedNodeId);
  }, [renderConstruction, selectedNodeId]);

  const selectionBounds: WorldRect | undefined = useMemo(() => {
    const bounds = selectedNode?.bounds;
    if (!bounds) {
      return undefined;
    }
    return {
      minX: bounds.x,
      minY: bounds.y,
      width: bounds.width,
      height: bounds.height,
    };
  }, [selectedNode]);

  const inspectionInkBounds = useMemo(
    () => inkBoundsToWorldRect(inspectionGeometry?.inkBounds),
    [inspectionGeometry],
  );

  const dimNonSelectedOverlays =
    workspaceTab === "construct" && constructionIsolated && Boolean(selectedNodeId);

  const overlays: readonly ArtboardOverlayAnchor[] = useMemo(() => {
    const anchors: ArtboardOverlayAnchor[] = [
      {
        id: "viewbox-origin",
        worldX: viewBox[0],
        worldY: viewBox[1],
        ...(dimNonSelectedOverlays ? { dimmed: true } : {}),
      },
    ];
    if (selectedNode?.bounds) {
      const { x, y, width, height } = selectedNode.bounds;
      anchors.push({
        id: `construction-highlight-${selectedNode.id}`,
        worldRect: {
          minX: x,
          minY: y,
          width,
          height,
        },
        node: (
          <span className="box-border block h-full w-full rounded border-2 border-accent bg-accent/15 shadow-sm ring-1 ring-accent/60" />
        ),
      });
    }
    // Anchors/extrema from inspectSvg / motif-svg resolved — already root user space.
    anchors.push(
      ...overlaysFromInspectionGeometry(inspectionGeometry).map((overlay) => ({
        ...overlay,
        ...(dimNonSelectedOverlays ? { dimmed: true } : {}),
      })),
    );
    anchors.push(
      ...buildParameterHandleOverlays({
        workspaceTab,
        selector,
        selectedNode,
        baseArgs,
        resolvedArgs: renderArgs,
      }),
    );
    return anchors;
  }, [
    baseArgs,
    dimNonSelectedOverlays,
    inspectionGeometry,
    renderArgs,
    selectedNode,
    selector,
    viewBox,
    workspaceTab,
  ]);

  const showServiceUnavailable =
    hasParamOverrides && serviceHealth === "unavailable";

  return (
    <Layout
      title={title}
      subtitle={`${design.id}/${variantId}`}
      breadcrumbs={[
        { label: "Designs", href: "/" },
        { label: design.title, href: designPath(design.id) },
        { label: title },
      ]}
      controls={
        <div className="flex flex-col gap-3">
          <BackgroundToggle
            background={preview.background}
            customColor={preview.customColor}
            onBackgroundChange={(background) =>
              onPreviewChange({ ...preview, background })
            }
            onCustomColorChange={(customColor) =>
              onPreviewChange({ ...preview, customColor })
            }
          />
          <ActualSizeToggle
            actualSize={preview.actualSize}
            onChange={(actualSize) =>
              onPreviewChange({ ...preview, actualSize })
            }
          />
          <a
            className="inline-flex items-center justify-center rounded-lg border border-line-strong bg-ink-raised px-3 py-2 text-[0.9rem] transition-[border-color,background] hover:border-accent hover:bg-accent-soft"
            href={renderPath(design.id, variantId)}
          >
            Open render surface
          </a>
        </div>
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-3">
          {showServiceUnavailable ? (
            <p
              className="m-0 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[0.9rem] text-amber-100"
              role="status"
            >
              Service unavailable — parameter previews need the Motif service on
              127.0.0.1:4781.
            </p>
          ) : null}
          {paramRenderPending ? (
            <p className="m-0 text-[0.85rem] text-paper-muted" role="status">
              Rendering parameter preview…
            </p>
          ) : null}
          <ArtboardViewport
            src={artworkSrc}
            alt={`${design.id}/${variantId}`}
            pixelWidth={design.canvas.width}
            pixelHeight={design.canvas.height}
            viewBox={viewBox}
            options={preview}
            {...(inspectionInkBounds !== undefined
              ? { inkBounds: inspectionInkBounds }
              : {})}
            {...(selectionBounds !== undefined ? { selectionBounds } : {})}
            overlays={overlays}
          />
        </div>
        <aside className="rounded-[14px] border border-line bg-surface p-4">
          <p
            className="m-0 mb-3 text-[0.8rem] text-paper-muted"
            role="status"
            aria-label="Design revision"
            data-testid="design-revision"
          >
            {revisionHash ? `Revision ${revisionHash}` : "Revision pending"}
          </p>
          <Tabs.Root
            value={workspaceTab}
            onValueChange={(value) => {
              if (typeof value === "string") {
                setWorkspaceTab(value as DesignWorkspaceTab);
              }
            }}
          >
            <Tabs.List className="mb-4 w-full flex-wrap">
              {WORKSPACE_TABS.map((tab) => (
                <Tabs.Tab key={tab.id} value={tab.id}>
                  {tab.label}
                </Tabs.Tab>
              ))}
            </Tabs.List>
            <Tabs.Panel value="design">
              <DesignMetadataPanel design={design} variantId={variantId} />
            </Tabs.Panel>
            <Tabs.Panel value="construct">
              <ConstructPanel
                construction={renderConstruction}
                design={design}
                variant={variant}
                variantId={variantId}
              />
            </Tabs.Panel>
            <Tabs.Panel value="inspect">
              <InspectPanel
                design={design}
                variant={variant}
                variantId={variantId}
                svgSrc={artworkSrc}
                inspectionGeometry={inspectionGeometry}
                onInspectionGeometry={setInspectionGeometry}
              />
            </Tabs.Panel>
            <Tabs.Panel value="evaluate">
              <EvaluatePanel selector={selector} revisionHash={revisionHash} />
            </Tabs.Panel>
          </Tabs.Root>
        </aside>
      </div>
    </Layout>
  );
}