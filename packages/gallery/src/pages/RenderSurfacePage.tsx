import { useState } from "preact/hooks";

import { renderSvgUrl } from "../api.ts";
import { PreviewFrame } from "../components/PreviewControls.tsx";
import type { GalleryDesign, PreviewOptions } from "../types.ts";

interface RenderSurfacePageProps {
  design: GalleryDesign;
  variantId: string;
  preview: PreviewOptions;
}

export function RenderSurfacePage({
  design,
  variantId,
  preview,
}: RenderSurfacePageProps) {
  const [ready, setReady] = useState(false);

  return (
    <div
      class="render-surface"
      data-motif-surface="render"
      data-motif-ready={ready ? "true" : "false"}
    >
      <PreviewFrame
        src={renderSvgUrl(design.id, variantId)}
        alt={`${design.id}/${variantId}`}
        width={design.canvas.width}
        height={design.canvas.height}
        options={preview}
        onLoad={() => setReady(true)}
      />
    </div>
  );
}
