import { useMemo } from "react";

import type {
  GalleryConstructionGraph,
  GalleryConstructionNode,
} from "../types.ts";

interface ConstructionGuidesProps {
  construction: GalleryConstructionGraph;
  selectedNode: GalleryConstructionNode | undefined;
}

export function ConstructionGuides({
  construction,
  selectedNode,
}: ConstructionGuidesProps) {
  const guides = useMemo(() => {
    const entries: { key: string; label: string; value: string }[] = [];
    for (const relationship of construction.relationships ?? []) {
      entries.push({
        key: `rel-${relationship}`,
        label: relationship,
        value: "relationship",
      });
    }
    const parameterSource = selectedNode
      ? [selectedNode]
      : [...construction.nodes];
    for (const node of parameterSource) {
      const parameters = node.parameters;
      if (!parameters) {
        continue;
      }
      for (const [name, value] of Object.entries(parameters).sort(([a], [b]) =>
        a.localeCompare(b),
      )) {
        entries.push({
          key: `param-${node.id}-${name}`,
          label: selectedNode ? name : `${node.label} · ${name}`,
          value: String(value),
        });
      }
    }
    return entries;
  }, [construction, selectedNode]);

  if (guides.length === 0) {
    return (
      <p className="m-0 text-[0.85rem] text-paper-muted">
        No construction guides for this revision.
      </p>
    );
  }

  return (
    <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
      {guides.map((guide) => (
        <li
          key={guide.key}
          className="flex items-baseline justify-between gap-2 rounded-lg border border-line bg-ink-raised px-3 py-1.5 text-[0.85rem]"
        >
          <span className="break-words text-paper">{guide.label}</span>
          <span className="shrink-0 font-mono text-[0.75rem] text-paper-muted">
            {guide.value}
          </span>
        </li>
      ))}
    </ul>
  );
}