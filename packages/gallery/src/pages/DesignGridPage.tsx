import { useMemo, useState } from "preact/hooks";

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
        <div class="controls-stack">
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
            onChange={(actualSize) => onPreviewChange({ ...preview, actualSize })}
          />
        </div>
      }
    >
      {design.variants.length === 0 ? (
        <EmptyState message="This design has no variants." />
      ) : visibleVariants.length === 0 ? (
        <EmptyState message="No variants match the current filters." />
      ) : (
        <div class="variant-grid">
          {visibleVariants.map((variant) => (
            <a
              key={variant.id}
              class="variant-card"
              href={variantPath(design.id, variant.id)}
            >
              <PreviewFrame
                src={renderSvgUrl(design.id, variant.id)}
                alt={`${design.id}/${variant.id}`}
                width={design.canvas.width}
                height={design.canvas.height}
                options={preview}
              />
              <div class="variant-meta">
                <strong>{variant.title ?? variant.id}</strong>
                <span>{variant.id}</span>
                {variant.status || (variant.tags && variant.tags.length > 0) ? (
                  <span class="variant-badges">
                    {variant.status ? (
                      <span class="badge">{variant.status}</span>
                    ) : null}
                    {variant.tags?.map((tag) => (
                      <span key={tag} class="badge badge-muted">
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