import { useMemo } from "react";
import { Tabs } from "@motif/ui";

import {
  buildSelector,
  RENDER_SUPPORTS_ARG_QUERY,
  renderSvgUrl,
} from "../api.ts";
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
import { InspectPanel } from "../design-workspace/InspectPanel.tsx";
import { exposedArgs, resolvedArgs } from "../design-workspace/args.ts";
import { designPath, renderPath } from "../router.ts";
import { useGalleryViewport, type DesignWorkspaceTab } from "../store.ts";
import type { GalleryDesign, PreviewOptions } from "../types.ts";

interface DesignDetailPageProps {
  design: GalleryDesign;
  variantId: string;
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
  const argOverrides = useGalleryViewport((state) =>
    state.argOverridesBySelector[buildSelector(design.id, variantId)],
  );

  const renderArgs = useMemo(() => {
    const base = exposedArgs(design, variant);
    return resolvedArgs(base, argOverrides);
  }, [design, variant, argOverrides]);

  const renderSrc = useMemo(
    () =>
      renderSvgUrl(
        design.id,
        variantId,
        RENDER_SUPPORTS_ARG_QUERY ? renderArgs : undefined,
      ),
    [design.id, variantId, renderArgs],
  );

  const selectedNode = useMemo(() => {
    if (!selectedNodeId) {
      return undefined;
    }
    return design.construction?.nodes.find((node) => node.id === selectedNodeId);
  }, [design.construction, selectedNodeId]);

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

  const overlays: readonly ArtboardOverlayAnchor[] = useMemo(() => {
    const anchors: ArtboardOverlayAnchor[] = [
      {
        id: "viewbox-origin",
        worldX: viewBox[0],
        worldY: viewBox[1],
      },
    ];
    if (selectedNode?.bounds) {
      const { x, y, width, height } = selectedNode.bounds;
      anchors.push({
        id: `construction-${selectedNode.id}`,
        worldX: x + width / 2,
        worldY: y + height / 2,
        node: (
          <span className="block h-2.5 w-2.5 rounded-full border-2 border-accent bg-paper shadow-sm" />
        ),
      });
    }
    return anchors;
  }, [selectedNode, viewBox]);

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
        <ArtboardViewport
          src={renderSrc}
          alt={`${design.id}/${variantId}`}
          pixelWidth={design.canvas.width}
          pixelHeight={design.canvas.height}
          viewBox={viewBox}
          options={preview}
          {...(selectionBounds !== undefined ? { selectionBounds } : {})}
          overlays={overlays}
        />
        <aside className="rounded-[14px] border border-line bg-surface p-4">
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
              <ConstructPanel design={design} />
            </Tabs.Panel>
            <Tabs.Panel value="inspect">
              <InspectPanel
                design={design}
                variant={variant}
                variantId={variantId}
              />
            </Tabs.Panel>
            <Tabs.Panel value="evaluate">
              <EvaluatePanel />
            </Tabs.Panel>
          </Tabs.Root>
        </aside>
      </div>
    </Layout>
  );
}