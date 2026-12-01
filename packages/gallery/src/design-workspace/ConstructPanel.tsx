import { useMemo } from "react";

import { EmptyState } from "../components/Layout.tsx";
import { useGalleryViewport } from "../store.ts";
import type {
  GalleryConstructionGraph,
  GalleryConstructionNode,
  GalleryDesign,
  GalleryVariant,
} from "../types.ts";
import { ConstructionGuides } from "./ConstructionGuides.tsx";
import { ConstructionParameterDrafts } from "./ConstructionParameterDrafts.tsx";

interface ConstructPanelProps {
  construction: GalleryConstructionGraph | undefined;
  design: GalleryDesign;
  variant: GalleryVariant | undefined;
  variantId: string;
}

export function ConstructPanel({
  construction,
  design,
  variant,
  variantId,
}: ConstructPanelProps) {
  const selectedId = useGalleryViewport((state) => state.selectedConstructionNodeId);
  const hiddenIds = useGalleryViewport((state) => state.hiddenConstructionNodeIds);
  const isolated = useGalleryViewport((state) => state.constructionIsolated);
  const setSelectedId = useGalleryViewport(
    (state) => state.setSelectedConstructionNodeId,
  );
  const toggleHidden = useGalleryViewport(
    (state) => state.toggleHiddenConstructionNode,
  );
  const setIsolated = useGalleryViewport((state) => state.setConstructionIsolated);

  const nodes = useMemo(() => {
    if (!construction || construction.nodes.length === 0) {
      return [] as readonly GalleryConstructionNode[];
    }
    const sorted = [...construction.nodes].sort((a, b) =>
      a.label.localeCompare(b.label),
    );
    const visible = sorted.filter((node) => !hiddenIds.includes(node.id));
    if (isolated && selectedId) {
      return visible.filter((node) => node.id === selectedId);
    }
    return visible;
  }, [construction, hiddenIds, isolated, selectedId]);

  const selectedNode = useMemo(() => {
    if (!selectedId || !construction) {
      return undefined;
    }
    return construction.nodes.find((node) => node.id === selectedId);
  }, [construction, selectedId]);

  if (!construction || construction.nodes.length === 0) {
    return (
      <EmptyState message="No construction graph for this revision. Run a service render that returns construction, or open a design module that emits one." />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <section>
        <h2 className="font-display m-0 mb-2 text-[0.95rem]">Nodes</h2>
        {hiddenIds.length > 0 ? (
          <ul className="m-0 mb-2 flex list-none flex-col gap-1 p-0">
            {construction.nodes
              .filter((node) => hiddenIds.includes(node.id))
              .map((node) => (
                <li key={`hidden-${node.id}`}>
                  <button
                    type="button"
                    className="rounded-md border border-line bg-ink-raised px-2 py-1 text-[0.75rem] text-paper-muted hover:border-accent"
                    onClick={() => toggleHidden(node.id)}
                  >
                    Unhide {node.label}
                  </button>
                </li>
              ))}
          </ul>
        ) : null}
        {nodes.length === 0 ? (
          <p className="m-0 text-[0.85rem] text-paper-muted">
            All construction nodes are hidden.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {nodes.map((node) => {
              const active = node.id === selectedId;
              const panelOnlyHighlight = active && !node.bounds;
              return (
                <li key={node.id}>
                  <div
                    className={[
                      "flex flex-col gap-1.5 rounded-lg border p-0",
                      panelOnlyHighlight
                        ? "border-accent bg-accent-soft/30"
                        : "border-transparent",
                    ].join(" ")}
                  >
                    <button
                      type="button"
                      data-testid="construction-node"
                      className={[
                        "w-full rounded-lg border px-3 py-2 text-left text-[0.9rem] transition-colors",
                        active
                          ? "border-accent bg-accent-soft font-semibold text-accent-text"
                          : "border-line bg-ink-raised hover:border-accent hover:bg-accent-soft/40",
                      ].join(" ")}
                      aria-pressed={active}
                      onClick={() => setSelectedId(active ? null : node.id)}
                    >
                      <span className="block">{node.label}</span>
                      <span className="mt-0.5 block text-[0.75rem] text-paper-muted">
                        {node.id}
                        {panelOnlyHighlight ? " · no artboard geometry" : null}
                      </span>
                    </button>
                    {active ? (
                      <div className="flex flex-wrap gap-2 px-1 pb-1">
                        <button
                          type="button"
                          className={[
                            "rounded-md border px-2 py-1 text-[0.75rem]",
                            isolated
                              ? "border-accent bg-accent-soft text-accent-text"
                              : "border-line bg-ink-raised hover:border-accent",
                          ].join(" ")}
                          aria-pressed={isolated}
                          onClick={() => setIsolated(!isolated)}
                        >
                          {isolated ? "End isolate" : "Isolate"}
                        </button>
                        <button
                          type="button"
                          data-testid="construction-hide"
                          className="rounded-md border border-line bg-ink-raised px-2 py-1 text-[0.75rem] hover:border-accent"
                          onClick={() => toggleHidden(node.id)}
                        >
                          Hide
                        </button>
                      </div>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <h2 className="font-display m-0 mb-2 text-[0.95rem]">Guides</h2>
        <ConstructionGuides
          construction={construction}
          selectedNode={selectedNode}
        />
      </section>
      <section>
        <h2 className="font-display m-0 mb-2 text-[0.95rem]">Parameter drafts</h2>
        <ConstructionParameterDrafts
          design={design}
          variant={variant}
          variantId={variantId}
        />
      </section>
    </div>
  );
}