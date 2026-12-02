import Color from "colorjs.io";

import { looksLikeCssColor } from "./css-color.ts";

export const SEMANTIC_COLOR_ROLES = ["ink", "paper", "accent"] as const;

export type SemanticColorRole = (typeof SEMANTIC_COLOR_ROLES)[number];

const SEMANTIC_ALIASES: Record<string, SemanticColorRole> = {
  ink: "ink",
  foreground: "ink",
  paper: "paper",
  background: "paper",
  accent: "accent",
};

export interface SemanticColors {
  ink: string;
  paper: string;
  accent: string;
}

export interface ColorLabState {
  source: SemanticColors;
  proposed: SemanticColors;
  placementContexts: Readonly<Record<string, string>>;
}

export function splitIdentityColors(contexts: Readonly<Record<string, string>>): {
  semantic: Partial<SemanticColors>;
  placement: Record<string, string>;
} {
  const semantic: Partial<SemanticColors> = {};
  const placement: Record<string, string> = {};

  for (const [key, value] of Object.entries(contexts)) {
    const role = SEMANTIC_ALIASES[key.toLowerCase()];
    if (role && looksLikeCssColor(value)) {
      semantic[role] = value.trim();
      continue;
    }
    if (looksLikeCssColor(value)) {
      placement[key] = value.trim();
    } else {
      placement[key] = value;
    }
  }

  return { semantic, placement };
}

export function defaultSemanticColors(
  partial: Partial<SemanticColors>,
): SemanticColors {
  return {
    ink: partial.ink ?? "#111111",
    paper: partial.paper ?? "#f5f0e8",
    accent: partial.accent ?? "#2f6f63",
  };
}

export interface OklchComponents {
  l: number;
  c: number;
  h: number;
}

export function parseOklch(css: string): OklchComponents | null {
  const match = css
    .trim()
    .match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/i);
  if (!match) {
    return null;
  }
  const lRaw = Number.parseFloat(match[1]!);
  const hasPercent = match[2] === "%";
  const l = hasPercent ? lRaw / 100 : lRaw;
  return {
    l,
    c: Number.parseFloat(match[3]!),
    h: Number.parseFloat(match[4]!),
  };
}

function oklchComponentsFromColor(color: Color): OklchComponents {
  const mapped = color.clone().toGamut({ space: "srgb" });
  const [l, c, h] = mapped.to("oklch").coords;
  return {
    l: l ?? 0,
    c: c ?? 0,
    h: h ?? 0,
  };
}

/** Parse any CSS color token into gamut-mapped OKLCH components. */
export function cssToOklch(css: string): OklchComponents {
  try {
    return oklchComponentsFromColor(new Color(css.trim()));
  } catch {
    return { l: 0.5, c: 0.05, h: 200 };
  }
}

export function formatOklch(components: OklchComponents): string {
  const color = new Color("oklch", [components.l, components.c, components.h]);
  const mapped = oklchComponentsFromColor(color);
  const lPercent = (mapped.l * 100).toFixed(1);
  return `oklch(${lPercent}% ${mapped.c.toFixed(3)} ${mapped.h.toFixed(1)})`;
}

export function adjustOklch(
  base: OklchComponents,
  delta: Partial<OklchComponents>,
): OklchComponents {
  const adjusted = {
    l: Math.min(1, Math.max(0, base.l + (delta.l ?? 0))),
    c: Math.max(0, base.c + (delta.c ?? 0)),
    h: (base.h + (delta.h ?? 0) + 360) % 360,
  };
  const color = new Color("oklch", [adjusted.l, adjusted.c, adjusted.h]);
  return oklchComponentsFromColor(color);
}

export function relativeLuminanceFromHex(hex: string): number {
  try {
    return new Color(hex.trim()).to("srgb").luminance;
  } catch {
    return 0;
  }
}

export function contrastRatio(foreground: string, background: string): number {
  try {
    const fg = new Color(foreground.trim());
    const bg = new Color(background.trim());
    return fg.contrast(bg, "WCAG21");
  } catch {
    return 1;
  }
}

export function contrastNote(ink: string, paper: string): string {
  const ratio = contrastRatio(ink, paper);
  const formatted = ratio.toFixed(2);
  if (ratio >= 7) {
    return `${formatted}:1 — strong body text contrast (WCAG AAA target).`;
  }
  if (ratio >= 4.5) {
    return `${formatted}:1 — acceptable UI text contrast (WCAG AA).`;
  }
  if (ratio >= 3) {
    return `${formatted}:1 — large text only; consider darkening ink or lightening paper.`;
  }
  return `${formatted}:1 — insufficient contrast for typography; adjust ink or paper.`;
}

export function buildDtcg202510Export(
  identityId: string,
  proposed: SemanticColors,
): string {
  const document = {
    $schema: "https://www.designtokens.org/schemas/2025.10/format.json",
    $description: `Motif color lab export for identity ${identityId}`,
    ink: colorToken("ink", proposed.ink),
    paper: colorToken("paper", proposed.paper),
    accent: colorToken("accent", proposed.accent),
  };
  return JSON.stringify(document, null, 2);
}

function colorToken(name: string, css: string): Record<string, unknown> {
  const oklch = parseOklch(css) ?? cssToOklch(css);
  return {
    $type: "color",
    $value: {
      colorSpace: "oklch",
      components: [oklch.l, oklch.c, oklch.h],
    },
    $description: `Semantic ${name} role`,
  };
}

export function downloadTextFile(filename: string, contents: string): void {
  const blob = new Blob([contents], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}