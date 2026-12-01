import { useEffect, useMemo, useState, type CSSProperties } from "react";

import { parseSelector, renderSvgUrl } from "../api.ts";
import { looksLikeCssColor } from "../css-color.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import { PreviewFrame } from "../components/PreviewControls.tsx";
import type {
  GalleryDesign,
  GalleryIdentity,
  PreviewOptions,
} from "../types.ts";
import { DEFAULT_PREVIEW_OPTIONS } from "../types.ts";

interface IdentityPageProps {
  identities: readonly GalleryIdentity[];
  designs: readonly GalleryDesign[];
}

type ThemeFilterOption = "light" | "dark" | "mono";

const THEME_BUTTONS: Array<{ id: ThemeFilterOption; label: string }> = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "mono", label: "Mono" },
];

interface IdentityRoleSlot {
  id: string;
  label: string;
  selector: string | undefined;
}

const LADDER_SIZES_PX = [16, 24, 32, 48, 64] as const;

const RENDERED_SHAPE_TAGS = new Set([
  "path",
  "circle",
  "rect",
  "ellipse",
  "line",
  "polyline",
  "polygon",
]);

const NON_RENDERED_ANCESTOR_TAGS = new Set([
  "defs",
  "clippath",
  "mask",
  "symbol",
  "metadata",
]);

type HardwareSafeVerdict =
  | { status: "pass"; reason: string }
  | { status: "fail"; reason: string };

function parseStrokeWidthValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number.parseFloat(trimmed.replace(/px$/i, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function strokeWidthOnElement(element: Element): number | null {
  const attribute = element.getAttribute("stroke-width");
  if (attribute !== null) {
    return parseStrokeWidthValue(attribute);
  }
  const style = element.getAttribute("style");
  if (!style) {
    return null;
  }
  const match = style.match(/(?:^|;)\s*stroke-width\s*:\s*([^;]+)/i);
  return match ? parseStrokeWidthValue(match[1]!) : null;
}

function hasNonRenderedAncestor(element: Element): boolean {
  let node: Element | null = element;
  while (node) {
    if (NON_RENDERED_ANCESTOR_TAGS.has(node.tagName.toLowerCase())) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

function parseOpacityZero(styleOrAttribute: string | null): boolean {
  if (styleOrAttribute === null) {
    return false;
  }
  const trimmed = styleOrAttribute.trim();
  if (trimmed === "0" || trimmed === "0.0") {
    return true;
  }
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed === 0;
}

function elementIsDisappearing(element: Element): boolean {
  if (element.getAttribute("display")?.trim().toLowerCase() === "none") {
    return true;
  }
  const style = element.getAttribute("style");
  if (style && /(?:^|;)\s*display\s*:\s*none\b/i.test(style)) {
    return true;
  }
  if (parseOpacityZero(element.getAttribute("opacity"))) {
    return true;
  }
  if (!style) {
    return false;
  }
  const opacityMatch = style.match(/(?:^|;)\s*opacity\s*:\s*([^;]+)/i);
  return opacityMatch ? parseOpacityZero(opacityMatch[1]!.trim()) : false;
}

function evaluateHardwareSafeSvg(svgText: string): HardwareSafeVerdict {
  const parser = new DOMParser();
  const document = parser.parseFromString(svgText, "image/svg+xml");
  if (document.querySelector("parsererror")) {
    return { status: "fail", reason: "SVG markup could not be parsed." };
  }

  const root = document.documentElement;
  if (root.tagName.toLowerCase() !== "svg") {
    return { status: "fail", reason: "Document root is not an SVG element." };
  }

  const elements: Element[] = [root, ...Array.from(root.querySelectorAll("*"))];

  for (const element of elements) {
    if (hasNonRenderedAncestor(element)) {
      continue;
    }
    if (elementIsDisappearing(element)) {
      return {
        status: "fail",
        reason: `Disappearing component: <${element.tagName.toLowerCase()}> uses opacity 0 or display none.`,
      };
    }
  }

  let anyStrokeWidth = false;
  for (const element of elements) {
    if (hasNonRenderedAncestor(element)) {
      continue;
    }
    const width = strokeWidthOnElement(element);
    if (width === null) {
      continue;
    }
    anyStrokeWidth = true;
    if (width > 0 && width < 1) {
      return {
        status: "fail",
        reason: `Hairline stroke: <${element.tagName.toLowerCase()}> stroke-width ${width} is below 1 CSS pixel.`,
      };
    }
  }

  const hasRenderableShape = elements.some((element) => {
    if (hasNonRenderedAncestor(element)) {
      return false;
    }
    return RENDERED_SHAPE_TAGS.has(element.tagName.toLowerCase());
  });

  if (anyStrokeWidth) {
    return {
      status: "pass",
      reason: "Every declared stroke-width is at least 1 CSS pixel (or zero).",
    };
  }

  if (hasRenderableShape) {
    return {
      status: "pass",
      reason: "No stroke-width attributes; at least one path or shape is present.",
    };
  }

  return {
    status: "fail",
    reason: "No path or shape elements remain in the rendered SVG.",
  };
}

function tryParseRoleSelector(
  selector: string | undefined,
): { designId: string; variantId: string; selector: string } | null {
  const trimmed = selector?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const { designId, variantId } = parseSelector(trimmed);
    return { designId, variantId, selector: trimmed };
  } catch {
    return null;
  }
}

function defaultCompareSelectors(
  identity: GalleryIdentity,
): { left: string; right: string } {
  const slots = listIdentityRoleSlots(identity);
  const byId = new Map(slots.map((slot) => [slot.id, slot.selector?.trim()]));
  const primaryMark = byId.get("mark");
  const mono = byId.get("mono");
  const first = slots.find((slot) => slot.selector?.trim())?.selector?.trim();
  const second = slots.find(
    (slot) =>
      slot.selector?.trim() &&
      slot.selector.trim() !== primaryMark &&
      slot.id !== "mark",
  )?.selector?.trim();

  const left = primaryMark ?? first ?? "";
  const right =
    mono && mono !== left
      ? mono
      : second && second !== left
        ? second
        : slots.find((slot) => {
            const value = slot.selector?.trim();
            return value && value !== left;
          })?.selector?.trim() ?? "";
  return { left, right };
}

function resolveLockupSelector(identity: GalleryIdentity): string | undefined {
  return (
    identity.lockups.primary ??
    (Object.keys(identity.lockups).length === 1
      ? Object.values(identity.lockups)[0]
      : undefined)
  );
}

function listIdentityRoleSlots(identity: GalleryIdentity): IdentityRoleSlot[] {
  return [
    {
      id: "mark",
      label: "Primary mark",
      selector: identity.marks.primary,
    },
    {
      id: "wordmark",
      label: "Wordmark",
      selector: identity.wordmarks.primary,
    },
    {
      id: "lockup",
      label: "Lockup",
      selector: resolveLockupSelector(identity),
    },
    {
      id: "small",
      label: "Small",
      selector: identity.marks.small,
    },
    {
      id: "mono",
      label: "Mono",
      selector: identity.marks.mono,
    },
  ];
}

function themeOptionAvailable(
  identity: GalleryIdentity,
  option: ThemeFilterOption,
): boolean {
  return identity.themes.available.some(
    (entry) => entry.toLowerCase() === option,
  );
}

function themeFilterFromDefault(
  identity: GalleryIdentity,
): ThemeFilterOption | null {
  const normalized = identity.themes.default.toLowerCase();
  if (
    normalized === "light" ||
    normalized === "dark" ||
    normalized === "mono"
  ) {
    return themeOptionAvailable(identity, normalized)
      ? normalized
      : null;
  }
  return null;
}

function ladderFrameStyle(options: PreviewOptions): CSSProperties {
  switch (options.background) {
    case "light":
      return { backgroundColor: "#ffffff" };
    case "dark":
      return { backgroundColor: "#1f1f24" };
    case "custom":
      return { backgroundColor: options.customColor };
    case "transparent":
      return {};
    default: {
      const exhaustive: never = options.background;
      return exhaustive;
    }
  }
}

function previewOptionsForThemeFilter(
  themeFilter: ThemeFilterOption | null,
): PreviewOptions {
  if (!themeFilter) {
    return DEFAULT_PREVIEW_OPTIONS;
  }
  if (themeFilter === "light") {
    return { ...DEFAULT_PREVIEW_OPTIONS, background: "light" };
  }
  if (themeFilter === "dark") {
    return { ...DEFAULT_PREVIEW_OPTIONS, background: "dark" };
  }
  return {
    ...DEFAULT_PREVIEW_OPTIONS,
    background: "custom",
    customColor: "#2a2a30",
  };
}

function resolveRoleCanvas(
  designs: readonly GalleryDesign[],
  selector: string,
): { width: number; height: number } {
  try {
    const { designId } = parseSelector(selector);
    const design = designs.find((entry) => entry.id === designId);
    if (design) {
      return design.canvas;
    }
  } catch {
    // invalid selector — fall through
  }
  return { width: 512, height: 512 };
}

function collectColorSwatches(
  identity: GalleryIdentity,
): Array<{ token: string; color: string }> {
  const swatches: Array<{ token: string; color: string }> = [];
  for (const [token, value] of Object.entries(identity.contexts)) {
    if (!looksLikeCssColor(value)) {
      continue;
    }
    swatches.push({ token, color: value.trim() });
  }
  return swatches.sort((left, right) => left.token.localeCompare(right.token));
}

function brandTokenName(role: string): string {
  return `--brand-${role}`;
}

export function IdentityPage({ identities, designs }: IdentityPageProps) {
  const [selectedIdentityId, setSelectedIdentityId] = useState<string>(() =>
    identities[0]?.id ?? "",
  );
  const selectedIdentity = useMemo(
    () => identities.find((entry) => entry.id === selectedIdentityId) ?? null,
    [identities, selectedIdentityId],
  );

  const [themeFilter, setThemeFilter] = useState<ThemeFilterOption | null>(
    null,
  );

  useEffect(() => {
    if (!selectedIdentity) {
      setThemeFilter(null);
      return;
    }
    setThemeFilter(themeFilterFromDefault(selectedIdentity));
  }, [selectedIdentity]);

  useEffect(() => {
    if (identities.length === 0) {
      setSelectedIdentityId("");
      return;
    }
    if (!identities.some((entry) => entry.id === selectedIdentityId)) {
      setSelectedIdentityId(identities[0]!.id);
    }
  }, [identities, selectedIdentityId]);

  const previewOptions = useMemo(
    () => previewOptionsForThemeFilter(themeFilter),
    [themeFilter],
  );

  const roleSlots = selectedIdentity
    ? listIdentityRoleSlots(selectedIdentity)
    : [];
  const swatches = selectedIdentity ? collectColorSwatches(selectedIdentity) : [];

  const primaryMarkRole = tryParseRoleSelector(selectedIdentity?.marks.primary);
  const primaryMarkSrc = primaryMarkRole
    ? renderSvgUrl(primaryMarkRole.designId, primaryMarkRole.variantId)
    : null;

  const comparableSlots = useMemo(
    () =>
      roleSlots.filter((slot) => tryParseRoleSelector(slot.selector) !== null),
    [roleSlots],
  );

  const [compareLeftSelector, setCompareLeftSelector] = useState("");
  const [compareRightSelector, setCompareRightSelector] = useState("");

  useEffect(() => {
    if (!selectedIdentity) {
      setCompareLeftSelector("");
      setCompareRightSelector("");
      return;
    }
    const defaults = defaultCompareSelectors(selectedIdentity);
    setCompareLeftSelector(defaults.left);
    setCompareRightSelector(defaults.right);
  }, [selectedIdentity]);

  const [hardwareSafeState, setHardwareSafeState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "error"; reason: string }
    | HardwareSafeVerdict
  >({ status: "idle" });

  useEffect(() => {
    if (!primaryMarkSrc) {
      setHardwareSafeState({ status: "idle" });
      return;
    }

    let cancelled = false;
    setHardwareSafeState({ status: "loading" });

    void (async () => {
      try {
        const response = await fetch(primaryMarkSrc);
        if (!response.ok) {
          throw new Error(String(response.status));
        }
        const svgText = await response.text();
        if (cancelled) {
          return;
        }
        setHardwareSafeState(evaluateHardwareSafeSvg(svgText));
      } catch {
        if (!cancelled) {
          setHardwareSafeState({
            status: "error",
            reason: "Could not load the primary mark SVG for hardware-safe check.",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [primaryMarkSrc]);

  return (
    <Layout
      title="Identity"
      subtitle="Brand mark roles, lockups, and palette for the selected identity"
      breadcrumbs={[{ label: "Identity" }]}
      controls={
        identities.length > 1 ? (
          <label className="flex flex-wrap items-center gap-2 text-[0.875rem]">
            <span className="text-paper-muted">Identity</span>
            <select
              className="rounded-lg border border-line bg-surface px-3 py-1.5 font-mono text-[0.82rem]"
              value={selectedIdentityId}
              onChange={(event) => setSelectedIdentityId(event.currentTarget.value)}
              aria-label="Select identity"
            >
              {identities.map((identity) => (
                <option key={identity.id} value={identity.id}>
                  {identity.title} ({identity.id})
                </option>
              ))}
            </select>
          </label>
        ) : undefined
      }
    >
      {identities.length === 0 ? (
        <EmptyState message="No identities in this project." />
      ) : !selectedIdentity ? (
        <EmptyState message="No identity selected." />
      ) : (
        <div className="flex flex-col gap-8">
          <header className="rounded-[14px] border border-line bg-surface px-4 py-4">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <strong className="font-display text-xl tracking-tight">
                {selectedIdentity.title}
              </strong>
              <span className="font-mono text-[0.8rem] text-paper-muted">
                {selectedIdentity.id}
              </span>
            </div>
            <p className="m-0 font-mono text-[0.78rem] text-paper-faint">
              {selectedIdentity.sourcePath}
            </p>
          </header>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="m-0 font-display text-lg tracking-tight">Theme</h2>
              <div className="flex flex-wrap gap-2">
                {THEME_BUTTONS.map((button) => {
                  const enabled = themeOptionAvailable(
                    selectedIdentity,
                    button.id,
                  );
                  const active = themeFilter === button.id;
                  return (
                    <button
                      key={button.id}
                      type="button"
                      disabled={!enabled}
                      aria-pressed={active}
                      onClick={() =>
                        enabled ? setThemeFilter(button.id) : undefined
                      }
                      className={
                        active
                          ? "rounded-lg border border-line-strong bg-accent-soft px-3 py-1.5 text-[0.85rem] font-semibold text-accent-text disabled:cursor-not-allowed disabled:opacity-40"
                          : "rounded-lg border border-line bg-surface px-3 py-1.5 text-[0.85rem] text-paper-muted transition hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-40"
                      }
                    >
                      {button.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {swatches.length === 0 ? (
              <p className="m-0 text-[0.875rem] text-paper-muted">
                No theme color swatches in contexts for this identity.
              </p>
            ) : (
              <ul className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2 lg:grid-cols-3">
                {swatches.map((entry) => (
                  <li
                    key={entry.token}
                    className="flex items-center gap-3 rounded-[14px] border border-line bg-surface px-4 py-3"
                  >
                    <span
                      className="size-10 shrink-0 rounded-lg border border-line shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
                      style={{
                        backgroundColor: `var(${brandTokenName(entry.token)}, ${entry.color})`,
                      }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <strong className="block font-mono text-[0.85rem]">
                        {brandTokenName(entry.token)}
                      </strong>
                      <span className="block truncate font-mono text-[0.78rem] text-paper-muted">
                        {entry.color}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="m-0 mb-4 font-display text-lg tracking-tight">
              Responsive ladder
            </h2>
            {!primaryMarkRole || !primaryMarkSrc ? (
              <p className="m-0 text-[0.875rem] text-paper-muted">
                No primary mark role defined for this identity.
              </p>
            ) : (
              <div
                data-testid="identity-ladder"
                className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface px-4 py-4"
              >
                <p className="m-0 font-mono text-[0.78rem] text-paper-muted">
                  {primaryMarkRole.selector}
                </p>
                <ul className="m-0 flex list-none flex-wrap items-end gap-6 p-0">
                  {LADDER_SIZES_PX.map((size) => (
                    <li
                      key={size}
                      className="flex flex-col items-center gap-2"
                      data-ladder-size={size}
                    >
                      <div
                        className={
                          previewOptions.background === "transparent"
                            ? "checkerboard flex min-h-[72px] min-w-[72px] items-center justify-center p-2"
                            : "flex min-h-[72px] min-w-[72px] items-center justify-center p-2"
                        }
                        style={ladderFrameStyle(previewOptions)}
                      >
                        <img
                          src={primaryMarkSrc}
                          alt={`Primary mark at ${size}px`}
                          width={size}
                          height={size}
                          className="object-contain"
                          style={{ width: `${size}px`, height: `${size}px` }}
                        />
                      </div>
                      <span className="font-mono text-[0.75rem] text-paper-muted">
                        {size}px
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section>
            <h2 className="m-0 mb-4 font-display text-lg tracking-tight">
              Hardware-safe check
            </h2>
            <div
              data-testid="hardware-safe"
              className="rounded-[14px] border border-line bg-surface px-4 py-4"
            >
              {!primaryMarkSrc ? (
                <p className="m-0 text-[0.875rem] text-paper-muted">
                  No primary mark to evaluate.
                </p>
              ) : hardwareSafeState.status === "loading" ||
                hardwareSafeState.status === "idle" ? (
                <p className="m-0 text-[0.875rem] text-paper-muted">
                  Checking primary mark SVG…
                </p>
              ) : hardwareSafeState.status === "error" ? (
                <p className="m-0 text-[0.875rem] text-paper-muted">
                  {hardwareSafeState.reason}
                </p>
              ) : (
                <p
                  className={
                    hardwareSafeState.status === "pass"
                      ? "m-0 text-[0.875rem] font-semibold text-emerald-700 dark:text-emerald-400"
                      : "m-0 text-[0.875rem] font-semibold text-rose-700 dark:text-rose-400"
                  }
                >
                  {hardwareSafeState.status === "pass" ? "Pass" : "Fail"}
                  {": "}
                  {hardwareSafeState.reason}
                </p>
              )}
            </div>
          </section>

          <section>
            <h2 className="m-0 mb-4 font-display text-lg tracking-tight">
              Compare roles
            </h2>
            {comparableSlots.length < 2 ? (
              <p className="m-0 text-[0.875rem] text-paper-muted">
                At least two role selectors are required for comparison.
              </p>
            ) : (
              <IdentityRoleComparison
                slots={comparableSlots}
                designs={designs}
                leftSelector={compareLeftSelector}
                rightSelector={compareRightSelector}
                onLeftSelectorChange={setCompareLeftSelector}
                onRightSelectorChange={setCompareRightSelector}
                previewOptions={previewOptions}
              />
            )}
          </section>

          <section>
            <h2 className="m-0 mb-4 font-display text-lg tracking-tight">Roles</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {roleSlots.map((slot) => {
                const selector = slot.selector?.trim();
                if (!selector) {
                  return (
                    <article
                      key={slot.id}
                      data-testid="identity-role"
                      data-role={slot.id}
                      className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-surface"
                    >
                      <RoleCardHeader slot={slot} selector={null} />
                      <p className="m-0 px-4 pb-4 text-[0.875rem] text-paper-muted">
                        No {slot.label.toLowerCase()} role defined for this
                        identity.
                      </p>
                    </article>
                  );
                }

                let designId: string;
                let variantId: string;
                try {
                  ({ designId, variantId } = parseSelector(selector));
                } catch {
                  return (
                    <article
                      key={slot.id}
                      data-testid="identity-role"
                      data-role={slot.id}
                      className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-surface"
                    >
                      <RoleCardHeader slot={slot} selector={selector} />
                      <p className="m-0 px-4 pb-4 text-[0.875rem] text-paper-muted">
                        Invalid selector for {slot.label.toLowerCase()}:{" "}
                        {selector}
                      </p>
                    </article>
                  );
                }

                const canvas = resolveRoleCanvas(designs, selector);
                const src = renderSvgUrl(designId, variantId);

                return (
                  <article
                    key={slot.id}
                    data-testid="identity-role"
                    data-role={slot.id}
                    className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-surface"
                  >
                    <RoleCardHeader slot={slot} selector={selector} />
                    <PreviewFrame
                      src={src}
                      alt={selector}
                      width={canvas.width}
                      height={canvas.height}
                      options={previewOptions}
                    />
                  </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </Layout>
  );
}

interface IdentityRoleComparisonProps {
  slots: readonly IdentityRoleSlot[];
  designs: readonly GalleryDesign[];
  leftSelector: string;
  rightSelector: string;
  onLeftSelectorChange: (value: string) => void;
  onRightSelectorChange: (value: string) => void;
  previewOptions: PreviewOptions;
}

function IdentityRoleComparison({
  slots,
  designs,
  leftSelector,
  rightSelector,
  onLeftSelectorChange,
  onRightSelectorChange,
  previewOptions,
}: IdentityRoleComparisonProps) {
  return (
    <div
      data-testid="identity-compare"
      className="flex flex-col gap-4 rounded-[14px] border border-line bg-surface px-4 py-4"
    >
      <div className="grid gap-4 md:grid-cols-2">
        <CompareRolePicker
          label="Left"
          slots={slots}
          value={leftSelector}
          onChange={onLeftSelectorChange}
        />
        <CompareRolePicker
          label="Right"
          slots={slots}
          value={rightSelector}
          onChange={onRightSelectorChange}
        />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <CompareRolePreview
          selector={leftSelector}
          designs={designs}
          previewOptions={previewOptions}
        />
        <CompareRolePreview
          selector={rightSelector}
          designs={designs}
          previewOptions={previewOptions}
        />
      </div>
    </div>
  );
}

function CompareRolePicker({
  label,
  slots,
  value,
  onChange,
}: {
  label: string;
  slots: readonly IdentityRoleSlot[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[0.875rem]">
      <span className="text-paper-muted">{label}</span>
      <select
        className="rounded-lg border border-line bg-surface px-3 py-1.5 font-mono text-[0.82rem]"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        aria-label={`${label} role selector`}
      >
        {slots.map((slot) => {
          const selector = slot.selector!.trim();
          return (
            <option key={slot.id} value={selector}>
              {slot.label} ({selector})
            </option>
          );
        })}
      </select>
    </label>
  );
}

function CompareRolePreview({
  selector,
  designs,
  previewOptions,
}: {
  selector: string;
  designs: readonly GalleryDesign[];
  previewOptions: PreviewOptions;
}) {
  const parsed = tryParseRoleSelector(selector);
  if (!parsed) {
    return (
      <p className="m-0 text-[0.875rem] text-paper-muted">Invalid selector.</p>
    );
  }

  const canvas = resolveRoleCanvas(designs, parsed.selector);
  const src = renderSvgUrl(parsed.designId, parsed.variantId);

  return (
    <div className="flex flex-col gap-2">
      <span className="font-mono text-[0.78rem] text-paper-muted">
        {parsed.selector}
      </span>
      <PreviewFrame
        src={src}
        alt={parsed.selector}
        width={canvas.width}
        height={canvas.height}
        options={previewOptions}
      />
    </div>
  );
}

function RoleCardHeader({
  slot,
  selector,
}: {
  slot: IdentityRoleSlot;
  selector: string | null;
}) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <strong className="text-[0.95rem]">{slot.label}</strong>
      {selector ? (
        <span className="font-mono text-[0.78rem] text-paper-muted">
          {selector}
        </span>
      ) : null}
    </div>
  );
}