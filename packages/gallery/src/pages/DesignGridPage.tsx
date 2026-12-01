import { useMemo, useState } from "react";

import { renderSvgUrl } from "../api.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import {
  ActualSizeToggle,
  BackgroundToggle,
  PreviewFrame,
} from "../components/PreviewControls.tsx";
import {
  VariantFilters,
  filterVariants,
  type VariantFilterState,
} from "../components/VariantFilters.tsx";
import { variantPath } from "../router.ts";
import type { GalleryDesign, PreviewOptions } from "../types.ts";

interface DesignGridPageProps {
  design: GalleryDesign;
  preview: PreviewOptions;
  onPreviewChange: (next: PreviewOptions) => void;
}

export function DesignGridPage({
  design,
  preview,
  onPreviewChange,
}: DesignGridPageProps) {
  const [filters, setFilters] = useState<VariantFilterState>({
    status: null,
    tag: null,
  });
  const visibleVariants = useMemo(
    () => filterVariants(design.variants, filters),
    [design.variants, filters],
  );

  return (
    <Layout
      title={design.title}
      subtitle={`${design.id} · ${visibleVariants.length} of ${design.variants.length} variants`}
      breadcrumbs={[
        { label: "Designs", href: "/" },
        { label: design.title },
      ]}
      controls={
        <div className="flex flex-col gap-3">
          <VariantFilters
            variants={design.variants}
            filters={filters}
            onChange={setFilters}
          />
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
        </div>
      }
    >
      {design.variants.length === 0 ? (
        <EmptyState message="This design has no variants." />
      ) : visibleVariants.length === 0 ? (
        <EmptyState message="No variants match the current filters." />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
          {visibleVariants.map((variant) => (
            <a
              key={variant.id}
              className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-surface transition-[border-color,box-shadow,transform] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-chrome"
              href={variantPath(design.id, variant.id)}
            >
              <PreviewFrame
                src={renderSvgUrl(design.id, variant.id)}
                alt={`${design.id}/${variant.id}`}
                width={design.canvas.width}
                height={design.canvas.height}
                options={preview}
              />
              <div className="flex flex-col gap-1 px-3.5 py-3">
                <strong>{variant.title ?? variant.id}</strong>
                <span className="text-[0.875rem] text-paper-muted">
                  {variant.id}
                </span>
                {variant.status || (variant.tags && variant.tags.length > 0) ? (
                  <span className="flex flex-wrap gap-1.5">
                    {variant.status ? (
                      <span className="inline-flex items-center rounded-full bg-accent-soft px-2 py-0.5 text-[0.72rem] font-semibold tracking-wide text-accent-text">
                        {variant.status}
                      </span>
                    ) : null}
                    {variant.tags?.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center rounded-full bg-white/6 px-2 py-0.5 text-[0.72rem] font-semibold tracking-wide text-paper-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </span>
                ) : null}
              </div>
            </a>
          ))}
        </div>
      )}
    </Layout>
  );
}
