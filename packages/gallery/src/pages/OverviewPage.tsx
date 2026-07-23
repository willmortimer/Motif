import { CardLink, EmptyState, Layout } from "../components/Layout.tsx";
import { designPath } from "../router.ts";
import type { GalleryDesign } from "../types.ts";

interface OverviewPageProps {
  projectRoot: string;
  designs: GalleryDesign[];
}

export function OverviewPage({ projectRoot, designs }: OverviewPageProps) {
  return (
    <Layout title="Designs" subtitle={projectRoot}>
      {designs.length === 0 ? (
        <EmptyState message="No designs discovered in this project." />
      ) : (
        <div class="card-grid">
          {designs.map((design) => (
            <CardLink
              key={design.id}
              href={designPath(design.id)}
              title={design.title}
              meta={`${design.id} · ${design.variants.length} variant${design.variants.length === 1 ? "" : "s"}`}
            />
          ))}
        </div>
      )}
    </Layout>
  );
}
