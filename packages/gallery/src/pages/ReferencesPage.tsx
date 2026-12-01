import { EmptyState, Layout } from "../components/Layout.tsx";
import type { GalleryReference } from "../types.ts";

interface ReferencesPageProps {
  references: readonly GalleryReference[] | undefined;
}

export function ReferencesPage({ references }: ReferencesPageProps) {
  const items = references ?? [];

  return (
    <Layout
      title="References"
      subtitle="Mood boards and reference material for this project"
      breadcrumbs={[{ label: "References" }]}
    >
      {items.length === 0 ? (
        <EmptyState message="No references in this project." />
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {items.map((entry) => (
            <li
              key={entry.id}
              className="rounded-[14px] border border-line bg-surface px-4 py-3"
            >
              <strong className="font-mono text-[0.9rem]">{entry.id}</strong>
              {entry.title ? (
                <span className="ml-2 text-[0.875rem] text-paper-muted">
                  {entry.title}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Layout>
  );
}