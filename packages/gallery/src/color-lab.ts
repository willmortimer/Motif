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
    .match(/^oklch\(\s*([\d.]+)(?:%)?\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/i);
  if (!match) {
    return null;
  }
  const lRaw = Number.parseFloat(match[1]!);
  const l = lRaw > 1 ? lRaw / 100 : lRaw;
  return {
    l,
    c: Number.parseFloat(match[2]!),
    h: Number.parseFloat(match[3]!),
  };
}

export function formatOklch(components: OklchComponents): string {
  const lPercent = (components.l * 100).toFixed(1);
  return `oklch(${lPercent}% ${components.c.toFixed(3)} ${components.h.toFixed(1)})`;
}

/** Parse hex (#rgb / #rrggbb) to approximate OKLCH via browser color parsing when available. */
export function hexToOklch(hex: string): OklchComponents {
  if (typeof document === "undefined") {
    return { l: 0.5, c: 0.05, h: 250 };
  }
  const probe = document.createElement("span");
  probe.style.color = hex;
  document.body.append(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { l: 0.5, c: 0.05, h: 250 };
  }
  ctx.fillStyle = computed || hex;
  ctx.fillRect(0, 0, 1, 1);
  const pixels = ctx.getImageData(0, 0, 1, 1).data;
  const rl = (pixels[0] ?? 0) / 255;
  const gl = (pixels[1] ?? 0) / 255;
  const bl = (pixels[2] ?? 0) / 255;
  const l =
    0.2126 * rl ** 2.2 + 0.7152 * gl ** 2.2 + 0.0722 * bl ** 2.2;
  return { l: Math.sqrt(l), c: 0.08, h: 200 };
}

export function adjustOklch(
  base: OklchComponents,
  delta: Partial<OklchComponents>,
): OklchComponents {
  return {
    l: Math.min(1, Math.max(0, base.l + (delta.l ?? 0))),
    c: Math.max(0, base.c + (delta.c ?? 0)),
    h: (base.h + (delta.h ?? 0) + 360) % 360,
  };
}

function srgbChannel(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminanceFromHex(hex: string): number {
  const normalized = hex.replace("#", "").trim();
  const full =
    normalized.length === 3
      ? normalized
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : normalized.padStart(6, "0").slice(0, 6);
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const R = srgbChannel(r);
  const G = srgbChannel(g);
  const B = srgbChannel(b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

export function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminanceFromHex(foreground);
  const l2 = relativeLuminanceFromHex(background);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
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
  const oklch = parseOklch(css);
  if (oklch) {
    return {
      $type: "color",
      $value: {
        colorSpace: "oklch",
        components: [oklch.l, oklch.c, oklch.h],
      },
      $description: `Semantic ${name} role`,
    };
  }
  return {
    $type: "color",
    $value: css,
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