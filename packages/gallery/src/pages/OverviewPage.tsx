import { DesignCard, EmptyState, Layout } from "../components/Layout.tsx";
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
      <div className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-[14px] border border-line bg-surface/88 px-[18px] py-4 backdrop-blur-sm">
          <strong className="font-display block text-2xl tracking-tight">
            {designs.length}
          </strong>
          <span className="text-[0.85rem] text-paper-muted">Designs</span>
        </div>
        <div className="rounded-[14px] border border-line bg-surface/88 px-[18px] py-4 backdrop-blur-sm">
          <strong className="font-display block text-2xl tracking-tight">
            {variantCount}
          </strong>
          <span className="text-[0.85rem] text-paper-muted">Variants</span>
        </div>
        <div className="rounded-[14px] border border-line bg-surface/88 px-[18px] py-4 backdrop-blur-sm">
          <strong className="font-display block text-2xl tracking-tight">
            {boards.length}
          </strong>
          <span className="text-[0.85rem] text-paper-muted">Boards</span>
        </div>
      </div>

      {designs.length === 0 ? (
        <EmptyState message="No designs discovered in this project." />
      ) : (
        <>
          <div className="mb-3.5 flex items-baseline justify-between gap-4">
            <h2 className="font-display m-0 text-[1.05rem] tracking-tight">
              Library
            </h2>
            {boards.length > 0 ? (
              <a href={boardsPath()} className="text-[0.85rem] text-accent-text">
                Browse boards →
              </a>
            ) : null}
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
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
