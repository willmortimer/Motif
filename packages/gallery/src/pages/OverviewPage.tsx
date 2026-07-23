import {
  DesignCard,
  EmptyState,
  Layout,
} from "../components/Layout.tsx";
import { renderSvgUrl } from "../api.ts";
import { boardsPath, designPath } from "../router.ts";
import type { GalleryBoard, GalleryDesign } from "../types.ts";

interface OverviewPageProps {
  projectRoot: string;
  designs: GalleryDesign[];
  boards: GalleryBoard[];
}

export function OverviewPage({
  projectRoot,
  designs,
  boards,
}: OverviewPageProps) {
  const variantCount = designs.reduce(
    (sum, design) => sum + design.variants.length,
    0,
  );

  return (
    <Layout
      title="Designs"
      subtitle={`Review marks and variants in ${projectRoot}`}
    >
      <div class="overview-stats">
        <div class="stat-tile">
          <strong>{designs.length}</strong>
          <span>Designs</span>
        </div>
        <div class="stat-tile">
          <strong>{variantCount}</strong>
          <span>Variants</span>
        </div>
        <div class="stat-tile">
          <strong>{boards.length}</strong>
          <span>Boards</span>
        </div>
      </div>

      {designs.length === 0 ? (
        <EmptyState message="No designs discovered in this project." />
      ) : (
        <>
          <div class="section-heading">
            <h2>Library</h2>
            {boards.length > 0 ? <a href={boardsPath()}>Browse boards →</a> : null}
          </div>
          <div class="design-grid">
            {designs.map((design) => {
              const first = design.variants[0];
              return (
                <DesignCard
                  key={design.id}
                  href={designPath(design.id)}
                  title={design.title}
                  meta={`${design.id} · ${design.variants.length} variant${design.variants.length === 1 ? "" : "s"}`}
                  {...(design.adapter !== undefined
                    ? { badge: design.adapter }
                    : {})}
                  {...(first
                    ? {
                        previewSrc: renderSvgUrl(design.id, first.id),
                        previewAlt: `${design.title} preview`,
                      }
                    : {})}
                />
              );
            })}
          </div>
        </>
      )}
    </Layout>
  );
}
