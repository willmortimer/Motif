import { parseSelector, renderSvgUrl } from "../api.ts";
import { EmptyState, ErrorState, Layout } from "../components/Layout.tsx";
import { PreviewFrame } from "../components/PreviewControls.tsx";
import { comparePath } from "../router.ts";
import type { DesignsResponse, PreviewOptions } from "../types.ts";

interface ComparePageProps {
  left: string | null;
  right: string | null;
  data: DesignsResponse;
  preview: PreviewOptions;
}

function resolveVariant(
  data: DesignsResponse,
  selector: string,
): {
  designId: string;
  variantId: string;
  title: string;
  width: number;
  height: number;
} | null {
  try {
    const { designId, variantId } = parseSelector(selector);
    const design = data.designs.find((entry) => entry.id === designId);
    const variant = design?.variants.find((entry) => entry.id === variantId);
    if (!design || !variant) {
      return null;
    }
    return {
      designId,
      variantId,
      title: `${design.title} / ${variant.title ?? variant.id}`,
      width: design.canvas.width,
      height: design.canvas.height,
    };
  } catch {
    return null;
  }
}

export function ComparePage({ left, right, data, preview }: ComparePageProps) {
  if (!left || !right) {
    return (
      <Layout
        title="Compare"
        subtitle="Side-by-side variant review"
        breadcrumbs={[{ label: "Compare" }]}
      >
        <EmptyState message="Add ?left=design/variant&right=design/variant to compare two renders." />
      </Layout>
    );
  }

  const leftTarget = resolveVariant(data, left);
  const rightTarget = resolveVariant(data, right);

  if (!leftTarget || !rightTarget) {
    const missing = [
      !leftTarget ? left : null,
      !rightTarget ? right : null,
    ]
      .filter((entry): entry is string => entry !== null)
      .join(", ");
    return (
      <Layout title="Compare" subtitle={comparePath(left, right)}>
        <ErrorState message={`Variant not found: ${missing}`} />
      </Layout>
    );
  }

  return (
    <Layout title="Compare" subtitle={`${left} vs ${right}`}>
      <div class="compare-grid">
        <section class="compare-panel">
          <h2>{leftTarget.title}</h2>
          <PreviewFrame
            src={renderSvgUrl(leftTarget.designId, leftTarget.variantId)}
            alt={left}
            width={leftTarget.width}
            height={leftTarget.height}
            options={preview}
          />
          <p class="compare-meta">
            <code>{left}</code>
          </p>
        </section>
        <section class="compare-panel">
          <h2>{rightTarget.title}</h2>
          <PreviewFrame
            src={renderSvgUrl(rightTarget.designId, rightTarget.variantId)}
            alt={right}
            width={rightTarget.width}
            height={rightTarget.height}
            options={preview}
          />
          <p class="compare-meta">
            <code>{right}</code>
          </p>
        </section>
      </div>
    </Layout>
  );
}
