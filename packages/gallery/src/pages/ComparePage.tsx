import { useMemo, useState } from "preact/hooks";

import { parseSelector, renderSvgUrl } from "../api.ts";
import { EmptyState, ErrorState, Layout } from "../components/Layout.tsx";
import { PreviewFrame } from "../components/PreviewControls.tsx";
import { comparePath, navigate } from "../router.ts";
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

function variantOptions(data: DesignsResponse): string[] {
  const selectors: string[] = [];
  for (const design of data.designs) {
    for (const variant of design.variants) {
      selectors.push(`${design.id}/${variant.id}`);
    }
  }
  return selectors;
}

export function ComparePage({ left, right, data, preview }: ComparePageProps) {
  const options = useMemo(() => variantOptions(data), [data]);
  const [draftLeft, setDraftLeft] = useState(left ?? options[0] ?? "");
  const [draftRight, setDraftRight] = useState(
    right ?? options[1] ?? options[0] ?? "",
  );

  if (!left || !right) {
    return (
      <Layout
        title="Compare"
        subtitle="Side-by-side variant review"
        breadcrumbs={[{ label: "Compare" }]}
      >
        {options.length < 2 ? (
          <EmptyState message="Need at least two variants in the project to compare." />
        ) : (
          <div class="compare-picker">
            <p class="compare-meta">
              Pick two selectors, or open a detail page and use Compare from the
              gallery bridge.
            </p>
            <label>
              Left
              <select
                value={draftLeft}
                onChange={(event) =>
                  setDraftLeft((event.currentTarget as HTMLSelectElement).value)
                }
              >
                {options.map((selector) => (
                  <option key={`l-${selector}`} value={selector}>
                    {selector}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Right
              <select
                value={draftRight}
                onChange={(event) =>
                  setDraftRight((event.currentTarget as HTMLSelectElement).value)
                }
              >
                {options.map((selector) => (
                  <option key={`r-${selector}`} value={selector}>
                    {selector}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              class="segment active"
              disabled={draftLeft.length === 0 || draftRight.length === 0}
              onClick={() => navigate(comparePath(draftLeft, draftRight))}
            >
              Compare
            </button>
          </div>
        )}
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
