import { useEffect, useMemo, useState } from "react";
import { Button } from "@motif/ui";

import {
  adjustOklch,
  buildDtcg202510Export,
  contrastNote,
  defaultSemanticColors,
  downloadTextFile,
  formatOklch,
  hexToOklch,
  parseOklch,
  SEMANTIC_COLOR_ROLES,
  splitIdentityColors,
  type SemanticColorRole,
  type SemanticColors,
} from "../color-lab.ts";
import { looksLikeCssColor } from "../css-color.ts";
import { EmptyState, Layout } from "../components/Layout.tsx";
import type { GalleryIdentity } from "../types.ts";

interface ThemesPageProps {
  identities: readonly GalleryIdentity[];
}

interface IdentityColorLabProps {
  identity: GalleryIdentity;
}

export function ThemesPage({ identities }: ThemesPageProps) {
  return (
    <Layout
      title="Color lab"
      subtitle="Semantic ink, paper, and accent roles — separate from placement contexts"
      breadcrumbs={[{ label: "Themes" }]}
    >
      {identities.length === 0 ? (
        <EmptyState message="No identities in this project." />
      ) : (
        <div className="grid gap-6">
          {identities.map((identity) => (
            <IdentityColorLab key={identity.id} identity={identity} />
          ))}
        </div>
      )}
    </Layout>
  );
}

function IdentityColorLab({ identity }: IdentityColorLabProps) {
  const { semantic, placement } = useMemo(
    () => splitIdentityColors(identity.contexts),
    [identity.contexts],
  );
  const source = useMemo(
    () => defaultSemanticColors(semantic),
    [semantic],
  );

  const [proposed, setProposed] = useState<SemanticColors>(source);
  const [oklchDraft, setOklchDraft] = useState<Record<SemanticColorRole, string>>(() =>
    toOklchDraft(source),
  );

  useEffect(() => {
    setProposed(source);
    setOklchDraft(toOklchDraft(source));
  }, [source]);

  const note = contrastNote(proposed.ink, proposed.paper);

  const onOklchSlider = (
    role: SemanticColorRole,
    channel: "l" | "c" | "h",
    delta: number,
  ) => {
    const current =
      parseOklch(proposed[role]) ?? parseOklch(oklchDraft[role]) ?? hexToOklch(proposed[role]);
    const next = adjustOklch(current, { [channel]: delta });
    const css = formatOklch(next);
    setProposed((state) => ({ ...state, [role]: css }));
    setOklchDraft((state) => ({ ...state, [role]: css }));
  };

  const onDownload = () => {
    downloadTextFile(
      `${identity.id}-color-lab.dtcg.json`,
      buildDtcg202510Export(identity.id, proposed),
    );
  };

  return (
    <section className="grid gap-4 rounded-[14px] border border-line bg-surface p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-base font-medium">{identity.title}</h2>
          <p className="m-0 text-[0.8125rem] text-paper-muted">
            Adjust OKLCH for semantic roles. Placement contexts stay read-only.
          </p>
        </div>
        <Button type="button" tone="accent" onClick={onDownload}>
          Download DTCG 2025.10 JSON
        </Button>
      </header>

      <p
        className="m-0 rounded-lg border border-line bg-ink-raised px-3 py-2 text-[0.8125rem] text-paper-muted"
        role="status"
      >
        {note}
      </p>

      <div className="grid gap-3 lg:grid-cols-3">
        {SEMANTIC_COLOR_ROLES.map((role) => (
          <SemanticRoleCard
            key={role}
            role={role}
            source={source[role]}
            proposed={proposed[role]}
            oklch={oklchDraft[role]}
            onAdjust={(channel, delta) => onOklchSlider(role, channel, delta)}
          />
        ))}
      </div>

      {Object.keys(placement).length > 0 ? (
        <div className="grid gap-2">
          <h3 className="m-0 text-[0.85rem] font-medium">Placement contexts</h3>
          <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(placement).map(([key, value]) => (
              <li
                key={key}
                className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-[0.8125rem]"
              >
                <span className="font-mono text-paper">{key}</span>
                <span className="text-paper-muted">→</span>
                {looksLikeCssColor(value) ? (
                  <>
                    <span
                      className="size-6 rounded-md border border-line"
                      style={{ backgroundColor: value }}
                      aria-hidden
                    />
                    <code className="font-mono text-[0.75rem]">{value}</code>
                  </>
                ) : (
                  <span>{value}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function SemanticRoleCard({
  role,
  source,
  proposed,
  oklch,
  onAdjust,
}: {
  role: SemanticColorRole;
  source: string;
  proposed: string;
  oklch: string;
  onAdjust: (channel: "l" | "c" | "h", delta: number) => void;
}) {
  const parsed = parseOklch(oklch) ?? parseOklch(proposed) ?? hexToOklch(proposed);

  return (
    <article className="grid gap-3 rounded-[10px] border border-line p-3">
      <h3 className="m-0 font-mono text-[0.85rem] uppercase tracking-wide">{role}</h3>
      <SideBySideSwatches source={source} proposed={proposed} />
      <p className="m-0 font-mono text-[0.72rem] text-paper-faint">{oklch}</p>
      <OklchSlider
        label="Lightness"
        value={parsed.l}
        min={0}
        max={1}
        step={0.01}
        onChange={(value) => onAdjust("l", value - parsed.l)}
      />
      <OklchSlider
        label="Chroma"
        value={parsed.c}
        min={0}
        max={0.4}
        step={0.005}
        onChange={(value) => onAdjust("c", value - parsed.c)}
      />
      <OklchSlider
        label="Hue"
        value={parsed.h}
        min={0}
        max={360}
        step={1}
        onChange={(value) => onAdjust("h", value - parsed.h)}
      />
    </article>
  );
}

function SideBySideSwatches({
  source,
  proposed,
}: {
  source: string;
  proposed: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <ColorChip label="Source" color={source} />
      <ColorChip label="Proposed" color={proposed} />
    </div>
  );
}

function ColorChip({ label, color }: { label: string; color: string }) {
  return (
    <div className="grid gap-1">
      <span className="text-[0.72rem] text-paper-muted">{label}</span>
      <span
        className="block h-10 rounded-lg border border-line"
        style={{ backgroundColor: color }}
      />
      <code className="truncate font-mono text-[0.68rem] text-paper-faint">
        {color}
      </code>
    </div>
  );
}

function OklchSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="grid gap-1 text-[0.75rem] text-paper-muted">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="font-mono text-paper-faint">{value.toFixed(3)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number.parseFloat(event.currentTarget.value))}
        className="w-full"
      />
    </label>
  );
}

function toOklchDraft(colors: SemanticColors): Record<SemanticColorRole, string> {
  const entries = SEMANTIC_COLOR_ROLES.map((role) => {
    const parsed = parseOklch(colors[role]);
    if (parsed) {
      return [role, colors[role]] as const;
    }
    const fromHex = hexToOklch(colors[role]);
    return [role, formatOklch(fromHex)] as const;
  });
  return Object.fromEntries(entries) as Record<SemanticColorRole, string>;
}