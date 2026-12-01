import { useMemo } from "react";

import { EmptyState } from "../components/Layout.tsx";
import { useGalleryViewport } from "../store.ts";
import type { GalleryConstructionGraph, GalleryConstructionNode } from "../types.ts";

interface ConstructPanelProps {
  construction: GalleryConstructionGraph | undefined;
}

export function ConstructPanel({ construction }: ConstructPanelProps) {
  const nodes = useMemo(() => {
    if (!construction || construction.nodes.length === 0) {
      return [] as readonly GalleryConstructionNode[];
    }
    return [...construction.nodes].sort((a, b) => a.label.localeCompare(b.label));
  }, [construction]);

  const selectedId = useGalleryViewport((state) => state.selectedConstructionNodeId);
  const setSelectedId = useGalleryViewport(
    (state) => state.setSelectedConstructionNodeId,
  );

  if (nodes.length === 0) {
    return (
      <EmptyState message="No construction graph for this revision. Run a service render that returns construction, or open a design module that emits one." />
    );
  }

  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {nodes.map((node) => {
        const active = node.id === selectedId;
        return (
          <li key={node.id}>
            <button
              type="button"
              className={[
                "w-full rounded-lg border px-3 py-2 text-left text-[0.9rem] transition-colors",
                active
                  ? "border-accent bg-accent-soft font-semibold text-accent-text"
                  : "border-line bg-ink-raised hover:border-accent hover:bg-accent-soft/40",
              ].join(" ")}
              aria-pressed={active}
              onClick={() =>
                setSelectedId(active ? null : node.id)
              }
            >
              <span className="block">{node.label}</span>
              <span className="mt-0.5 block text-[0.75rem] text-paper-muted">
                {node.id}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}