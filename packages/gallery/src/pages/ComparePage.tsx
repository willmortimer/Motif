import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Button, Tabs } from "@motif/ui";

import { parseSelector, renderSvgUrl } from "../api.ts";
import { ArtboardViewport, defaultViewBox } from "../artboard/index.ts";
import { EmptyState, ErrorState, Layout } from "../components/Layout.tsx";
import {
  ActualSizeToggle,
  BackgroundToggle,
  PreviewFrame,
} from "../components/PreviewControls.tsx";
import { comparePath } from "../router.ts";
import {
  useGalleryViewport,
  type CompareChoice,
} from "../store.ts";
import type { DesignsResponse, PreviewOptions } from "../types.ts";
import {
  COMPARE_LADDER_STEPS,
  ladderFrameDimensions,
  ladderLabel,
} from "./compare-ladder.ts";
import {
  findComparePreferenceForPair,
  formatCompareChoiceLabel,
  winningSelectorForPreference,
} from "./compare-preferences.ts";

type CompareLayoutMode = "split" | "overlay";

interface ComparePageProps {
  left: string | null;
  right: string | null;
  data: DesignsResponse;
  preview: PreviewOptions;
  onPreviewChange: (next: PreviewOptions) => void;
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
  viewBox: readonly [number, number, number, number];
} | null {
  try {
    const { designId, variantId } = parseSelector(selector);
    const design = data.designs.find((entry) => entry.id === designId);
    const variant = design?.variants.find((entry) => entry.id === variantId);
    if (!design || !variant) {
      return null;
    }
    const viewBox =
      design.canvas.viewBox ??
      defaultViewBox(design.canvas.width, design.canvas.height);
    return {
      designId,
      variantId,
      title: `${design.title} / ${variant.title ?? variant.id}`,
      width: design.canvas.width,
      height: design.canvas.height,
      viewBox,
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

interface CompareLadderColumnProps {
  label: string;
  selector: string;
  src: string;
  nativeWidth: number;
  nativeHeight: number;
  preview: PreviewOptions;
}

function CompareLadderColumn({
  label,
  selector,
  src,
  nativeWidth,
  nativeHeight,
  preview,
}: CompareLadderColumnProps) {
  const ladderPreview = useMemo(
    () => ({ ...preview, actualSize: true as const }),
    [preview],
  );
  return (
    <section className="grid gap-2">
      <h3 className="m-0 text-[0.85rem] font-medium text-paper">{label}</h3>
      <p className="m-0 text-[0.8rem] text-paper-muted">
        <code>{selector}</code>
      </p>
      <div className="grid gap-3">
        {COMPARE_LADDER_STEPS.map((step) => {
          const { width, height } = ladderFrameDimensions(
            nativeWidth,
            nativeHeight,
            step,
          );
          return (
            <div key={`${selector}-${step}`} className="grid gap-1">
              <span className="text-[0.75rem] text-paper-faint uppercase tracking-wide">
                {ladderLabel(step)}
              </span>
              <PreviewFrame
                src={src}
                alt={`${selector} at ${ladderLabel(step)}`}
                width={width}
                height={height}
                options={ladderPreview}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ComparePage({
  left,
  right,
  data,
  preview,
  onPreviewChange,
}: ComparePageProps) {
  const navigate = useNavigate();
  const options = useMemo(() => variantOptions(data), [data]);
  const [draftLeft, setDraftLeft] = useState(left ?? options[0] ?? "");
  const [draftRight, setDraftRight] = useState(
    right ?? options[1] ?? options[0] ?? "",
  );
  const [layoutMode, setLayoutMode] = useState<CompareLayoutMode>("split");
  const [preferenceChoice, setPreferenceChoice] = useState<CompareChoice>("left");
  const recordComparePreference = useGalleryViewport(
    (state) => state.recordComparePreference,
  );
  const recorded = useGalleryViewport((state) => state.comparePreferences);

  const pushCompare = (nextLeft: string, nextRight: string) => {
    void navigate({
      to: "/compare",
      search: { left: nextLeft, right: nextRight },
    });
  };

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
          <div className="grid max-w-[420px] gap-3 rounded-[14px] border border-line bg-surface p-4">
            <p className="m-0 text-[0.875rem] text-paper-muted">
              Pick two selectors, or open a detail page and use Compare from the
              gallery bridge.
            </p>
            <label className="grid gap-1.5 text-[0.875rem] text-paper-muted">
              Left
              <select
                className="rounded-lg border border-line bg-ink-raised px-2.5 py-2 font-inherit text-paper"
                value={draftLeft}
                onChange={(event) => setDraftLeft(event.currentTarget.value)}
              >
                {options.map((selector) => (
                  <option key={`l-${selector}`} value={selector}>
                    {selector}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1.5 text-[0.875rem] text-paper-muted">
              Right
              <select
                className="rounded-lg border border-line bg-ink-raised px-2.5 py-2 font-inherit text-paper"
                value={draftRight}
                onChange={(event) => setDraftRight(event.currentTarget.value)}
              >
                {options.map((selector) => (
                  <option key={`r-${selector}`} value={selector}>
                    {selector}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              tone="accent"
              disabled={draftLeft.length === 0 || draftRight.length === 0}
              onClick={() => pushCompare(draftLeft, draftRight)}
            >
              Compare
            </Button>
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

  const leftSrc = renderSvgUrl(leftTarget.designId, leftTarget.variantId);
  const rightSrc = renderSvgUrl(rightTarget.designId, rightTarget.variantId);
  const pairPreference = findComparePreferenceForPair(recorded, left, right);

  return (
    <Layout
      title="Compare"
      subtitle={`${left} vs ${right}`}
      controls={
        <div className="flex flex-col gap-3">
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
          <Tabs.Root
            value={layoutMode}
            onValueChange={(value) => {
              if (value === "split" || value === "overlay") {
                setLayoutMode(value);
              }
            }}
          >
            <Tabs.List aria-label="Compare layout">
              <Tabs.Tab value="split">Side by side</Tabs.Tab>
              <Tabs.Tab value="overlay">Overlay</Tabs.Tab>
            </Tabs.List>
          </Tabs.Root>
        </div>
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-[14px] border border-line bg-surface p-4">
        <label className="grid min-w-[200px] flex-1 gap-1.5 text-[0.875rem] text-paper-muted">
          Left
          <select
            className="rounded-lg border border-line bg-ink-raised px-2.5 py-2 font-inherit text-paper"
            value={left}
            onChange={(event) =>
              pushCompare(event.currentTarget.value, right)
            }
          >
            {options.map((selector) => (
              <option key={`cl-${selector}`} value={selector}>
                {selector}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-[200px] flex-1 gap-1.5 text-[0.875rem] text-paper-muted">
          Right
          <select
            className="rounded-lg border border-line bg-ink-raised px-2.5 py-2 font-inherit text-paper"
            value={right}
            onChange={(event) =>
              pushCompare(left, event.currentTarget.value)
            }
          >
            {options.map((selector) => (
              <option key={`cr-${selector}`} value={selector}>
                {selector}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="mb-1.5 text-[0.875rem] text-paper-muted">
            Prefer
          </legend>
          <div className="flex gap-2">
            <label className="flex items-center gap-1.5 text-[0.875rem]">
              <input
                type="radio"
                name="compare-choice"
                checked={preferenceChoice === "left"}
                onChange={() => setPreferenceChoice("left")}
              />
              Left
            </label>
            <label className="flex items-center gap-1.5 text-[0.875rem]">
              <input
                type="radio"
                name="compare-choice"
                checked={preferenceChoice === "right"}
                onChange={() => setPreferenceChoice("right")}
              />
              Right
            </label>
          </div>
        </fieldset>
        <Button
          type="button"
          tone="accent"
          onClick={() => recordComparePreference(left, right, preferenceChoice)}
        >
          Record preference
        </Button>
      </div>

      <div
        className="mb-4 rounded-[14px] border border-line bg-surface px-4 py-3"
        role="status"
      >
        {pairPreference ? (
          <p className="m-0 text-[0.875rem] text-paper-muted">
            Recorded winner for this pair:{" "}
            <strong className="text-paper">
              {winningSelectorForPreference(pairPreference)}
            </strong>{" "}
            <span className="text-paper-faint">
              ({formatCompareChoiceLabel(pairPreference.choice)} was chosen)
            </span>
          </p>
        ) : (
          <p className="m-0 text-[0.875rem] text-paper-muted">
            No preference recorded for this pair yet. Neither side is marked as
            the winner until you record a choice.
          </p>
        )}
      </div>

      {layoutMode === "overlay" ? (
        <section className="mb-6 grid gap-2">
          <h2 className="m-0 text-base">
            Overlay — right on left ({leftTarget.title} vs {rightTarget.title})
          </h2>
          <ArtboardViewport
            src={leftSrc}
            alt={left}
            pixelWidth={leftTarget.width}
            pixelHeight={leftTarget.height}
            viewBox={leftTarget.viewBox}
            options={preview}
            overlaySrc={rightSrc}
            overlayOpacity={0.45}
          />
        </section>
      ) : (
        <div className="mb-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <section className="grid gap-2">
            <h2 className="m-0 text-base">{leftTarget.title}</h2>
            <ArtboardViewport
              src={leftSrc}
              alt={left}
              pixelWidth={leftTarget.width}
              pixelHeight={leftTarget.height}
              viewBox={leftTarget.viewBox}
              options={preview}
            />
            <p className="m-0 text-[0.875rem] text-paper-muted">
              <code>{left}</code>
            </p>
          </section>
          <section className="grid gap-2">
            <h2 className="m-0 text-base">{rightTarget.title}</h2>
            <ArtboardViewport
              src={rightSrc}
              alt={right}
              pixelWidth={rightTarget.width}
              pixelHeight={rightTarget.height}
              viewBox={rightTarget.viewBox}
              options={preview}
            />
            <p className="m-0 text-[0.875rem] text-paper-muted">
              <code>{right}</code>
            </p>
          </section>
        </div>
      )}

      <section className="grid gap-3">
        <h2 className="m-0 text-base">Actual-size ladder</h2>
        <p className="m-0 text-[0.85rem] text-paper-muted">
          Each revision at 16px, 32px, and native canvas size using the
          actual-size preview.
        </p>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <CompareLadderColumn
            label="Left revision"
            selector={left}
            src={leftSrc}
            nativeWidth={leftTarget.width}
            nativeHeight={leftTarget.height}
            preview={preview}
          />
          <CompareLadderColumn
            label="Right revision"
            selector={right}
            src={rightSrc}
            nativeWidth={rightTarget.width}
            nativeHeight={rightTarget.height}
            preview={preview}
          />
        </div>
      </section>
    </Layout>
  );
}