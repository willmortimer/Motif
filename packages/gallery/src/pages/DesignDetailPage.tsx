import { renderSvgUrl } from "../api.ts";
import { Layout } from "../components/Layout.tsx";
import {
  ActualSizeToggle,
  BackgroundToggle,
  PreviewFrame,
} from "../components/PreviewControls.tsx";
import { designPath, renderPath } from "../router.ts";
import type { GalleryDesign, PreviewOptions } from "../types.ts";

interface DesignDetailPageProps {
  design: GalleryDesign;
  variantId: string;
  preview: PreviewOptions;
  onPreviewChange: (next: PreviewOptions) => void;
}

export function DesignDetailPage({
  design,
  variantId,
  preview,
  onPreviewChange,
}: DesignDetailPageProps) {
  const variant = design.variants.find((entry) => entry.id === variantId);
  const title = variant?.title ?? variantId;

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
        <div class="controls-stack">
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
          <a class="button-link" href={renderPath(design.id, variantId)}>
            Open render surface
          </a>
        </div>
      }
    >
      <div class="detail-layout">
        <PreviewFrame
          src={renderSvgUrl(design.id, variantId)}
          alt={`${design.id}/${variantId}`}
          width={design.canvas.width}
          height={design.canvas.height}
          options={preview}
        />
        <aside class="detail-panel">
          <h2>Metadata</h2>
          <dl>
            <dt>Design</dt>
            <dd>
              <a href={designPath(design.id)}>{design.title}</a>
            </dd>
            <dt>Variant</dt>
            <dd>{variantId}</dd>
            <dt>Canvas</dt>
            <dd>
              {design.canvas.width} × {design.canvas.height}px
            </dd>
            <dt>Source</dt>
            <dd>
              <code>{design.sourcePath}</code>
            </dd>
            {variant?.status ? (
              <>
                <dt>Status</dt>
                <dd>{variant.status}</dd>
              </>
            ) : null}
            {variant?.group ? (
              <>
                <dt>Group</dt>
                <dd>{variant.group}</dd>
              </>
            ) : null}
          </dl>
          <h2>Variants</h2>
          <ul class="variant-list">
            {design.variants.map((entry) => (
              <li key={entry.id}>
                <a
                  href={`/design/${encodeURIComponent(design.id)}/${encodeURIComponent(entry.id)}`}
                  aria-current={entry.id === variantId ? "page" : undefined}
                >
                  {entry.title ?? entry.id}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </Layout>
  );
}
