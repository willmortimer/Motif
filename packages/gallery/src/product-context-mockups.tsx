import { useCallback, useId, useMemo, useRef, useState } from "react";
import { Button } from "@motif/ui";

import { renderSvgUrl } from "./api.ts";
import { blobToBase64, registerReference } from "./service-v1.ts";

export type ProductContextVariant = "website-nav" | "desktop-titlebar" | "menu-bar";

export interface ProductMockupTheme {
  surface: string;
  chrome: string;
  text: string;
  border: string;
  accent: string;
}

const DEFAULT_THEME: ProductMockupTheme = {
  surface: "#f4f2ee",
  chrome: "#ebe8e2",
  text: "#1a1a1a",
  border: "#d8d4cc",
  accent: "#2f6f63",
};

interface ProductContextMockupsProps {
  projectRoot: string;
  markDesignId: string;
  markVariantId: string;
  theme?: ProductMockupTheme;
  onRegistered?: () => void;
}

export function ProductContextMockups({
  projectRoot,
  markDesignId,
  markVariantId,
  theme = DEFAULT_THEME,
  onRegistered,
}: ProductContextMockupsProps) {
  const markSrc = renderSvgUrl(markDesignId, markVariantId);
  const [busy, setBusy] = useState<ProductContextVariant | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const captureRootId = useId();

  const variants: Array<{ id: ProductContextVariant; label: string }> = useMemo(
    () => [
      { id: "website-nav", label: "Website navigation" },
      { id: "desktop-titlebar", label: "Desktop title bar" },
      { id: "menu-bar", label: "Menu bar" },
    ],
    [],
  );

  const captureAndRegister = useCallback(
    async (variant: ProductContextVariant) => {
      setBusy(variant);
      setStatus(null);
      try {
        const blob = await captureMockupPng({
          markSrc,
          variant,
          theme,
        });
        const id = `product-context-${variant}-${Date.now()}`;
        await registerReference({
          projectRoot,
          id,
          role: "context",
          importance: "supporting",
          group: "product-context",
          description: `Gallery capture: ${variant}`,
          mediaType: "image/png",
          bytesBase64: await blobToBase64(blob),
        });
        setStatus(`Registered ${id} from ${variant.replace(/-/g, " ")}.`);
        onRegistered?.();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setStatus(message);
      } finally {
        setBusy(null);
      }
    },
    [markSrc, onRegistered, projectRoot, theme],
  );

  return (
    <section
      className="grid gap-4 rounded-[14px] border border-line bg-surface p-4"
      id={captureRootId}
    >
      <header className="grid gap-1">
        <h2 className="m-0 text-[0.95rem] font-medium">Product contexts</h2>
        <p className="m-0 text-[0.8125rem] text-paper-muted">
          Parameterized placement previews reuse the selected mark. Captures
          register through the reference service.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        {variants.map((entry) => (
          <div key={entry.id} className="grid gap-2">
            <MockupPreview
              variant={entry.id}
              markSrc={markSrc}
              theme={theme}
              label={entry.label}
            />
            <Button
              type="button"
              tone="accent"
              disabled={busy !== null}
              onClick={() => void captureAndRegister(entry.id)}
            >
              {busy === entry.id ? "Capturing…" : "Capture as reference"}
            </Button>
          </div>
        ))}
      </div>

      {status ? (
        <p className="m-0 text-[0.8125rem] text-paper-muted" role="status">
          {status}
        </p>
      ) : null}
    </section>
  );
}

function MockupPreview({
  variant,
  markSrc,
  theme,
  label,
}: {
  variant: ProductContextVariant;
  markSrc: string;
  theme: ProductMockupTheme;
  label: string;
}) {
  const ref = useRef<HTMLElement>(null);
  return (
    <figure
      ref={ref}
      className="m-0 overflow-hidden rounded-[10px] border border-line"
      aria-label={label}
    >
      <MockupChrome variant={variant} markSrc={markSrc} theme={theme} />
      <figcaption className="border-t border-line bg-ink-raised px-2 py-1.5 text-[0.75rem] text-paper-muted">
        {label}
      </figcaption>
    </figure>
  );
}

export function MockupChrome({
  variant,
  markSrc,
  theme,
}: {
  variant: ProductContextVariant;
  markSrc: string;
  theme: ProductMockupTheme;
}) {
  const markSize = variant === "menu-bar" ? 14 : variant === "desktop-titlebar" ? 16 : 22;

  if (variant === "website-nav") {
    return (
      <div style={{ background: theme.surface, color: theme.text }}>
        <div
          className="flex items-center gap-3 px-3 py-2"
          style={{
            background: theme.chrome,
            borderBottom: `1px solid ${theme.border}`,
          }}
        >
          <img
            src={markSrc}
            alt=""
            width={markSize}
            height={markSize}
            className="shrink-0"
          />
          <span className="text-[0.78rem] font-semibold">Product</span>
          <nav className="ml-auto flex gap-3 text-[0.72rem] text-paper-muted">
            <span>Overview</span>
            <span style={{ color: theme.accent }}>Design</span>
            <span>Settings</span>
          </nav>
        </div>
        <MotionBlock padding={variant} theme={theme} />
      </div>
    );
  }

  if (variant === "desktop-titlebar") {
    return (
      <div
        className="flex items-center gap-2 px-2 py-1.5 text-[0.72rem]"
        style={{
          background: theme.chrome,
          borderBottom: `1px solid ${theme.border}`,
          color: theme.text,
        }}
      >
        <span className="flex gap-1" aria-hidden>
          <span className="inline-block size-2 rounded-full bg-[#ff5f57]" />
          <span className="inline-block size-2 rounded-full bg-[#febc2e]" />
          <span className="inline-block size-2 rounded-full bg-[#28c840]" />
        </span>
        <img
          src={markSrc}
          alt=""
          width={markSize}
          height={markSize}
          className="shrink-0"
        />
        <span className="truncate font-medium">Motif Studio</span>
        <span className="ml-auto text-paper-faint">⌘K</span>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 px-2 py-1 text-[0.7rem]"
      style={{
        background: theme.chrome,
        borderBottom: `1px solid ${theme.border}`,
        color: theme.text,
      }}
    >
      <img src={markSrc} alt="" width={markSize} height={markSize} />
      <span>File</span>
      <span>Edit</span>
      <span>View</span>
      <span style={{ color: theme.accent }}>Window</span>
      <span className="ml-auto text-paper-faint">Help</span>
    </div>
  );
}

function MotionBlock({
  padding,
  theme,
}: {
  padding: ProductContextVariant;
  theme: ProductMockupTheme;
}) {
  const height = padding === "website-nav" ? 72 : 48;
  return (
    <div
      className="px-3 py-3"
      style={{ minHeight: height, background: theme.surface }}
    >
      <div
        className="h-2 w-2/3 rounded bg-white/5"
        style={{ background: `${theme.text}14` }}
      />
    </div>
  );
}

export async function captureMockupPng(input: {
  markSrc: string;
  variant: ProductContextVariant;
  theme: ProductMockupTheme;
  width?: number;
  height?: number;
}): Promise<Blob> {
  const width = input.width ?? 360;
  const height =
    input.height ?? (input.variant === "website-nav" ? 140 : 48);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is unavailable");
  }

  const mark = await loadImage(input.markSrc);
  const markSize =
    input.variant === "menu-bar" ? 14 : input.variant === "desktop-titlebar" ? 16 : 22;

  ctx.fillStyle = input.theme.surface;
  ctx.fillRect(0, 0, width, height);

  if (input.variant === "website-nav") {
    ctx.fillStyle = input.theme.chrome;
    ctx.fillRect(0, 0, width, 40);
    ctx.strokeStyle = input.theme.border;
    ctx.beginPath();
    ctx.moveTo(0, 40);
    ctx.lineTo(width, 40);
    ctx.stroke();
    drawMark(ctx, mark, 12, 12, markSize);
    ctx.fillStyle = input.theme.text;
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillText("Product", 12 + markSize + 8, 26);
    ctx.fillStyle = input.theme.accent;
    ctx.font = "500 11px system-ui, sans-serif";
    ctx.fillText("Design", width - 72, 26);
  } else if (input.variant === "desktop-titlebar") {
    ctx.fillStyle = input.theme.chrome;
    ctx.fillRect(0, 0, width, height);
    drawTrafficLights(ctx, 10, 14);
    drawMark(ctx, mark, 52, 10, markSize);
    ctx.fillStyle = input.theme.text;
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillText("Motif Studio", 52 + markSize + 6, 22);
  } else {
    ctx.fillStyle = input.theme.chrome;
    ctx.fillRect(0, 0, width, height);
    drawMark(ctx, mark, 8, 8, markSize);
    ctx.fillStyle = input.theme.text;
    ctx.font = "500 11px system-ui, sans-serif";
    for (const [index, label] of ["File", "Edit", "View", "Window"].entries()) {
      ctx.fillStyle = label === "Window" ? input.theme.accent : input.theme.text;
      ctx.fillText(label, 8 + markSize + 8 + index * 44, 20);
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("PNG capture failed"));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

function drawMark(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  size: number,
) {
  ctx.drawImage(image, x, y, size, size);
}

function drawTrafficLights(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const colors = ["#ff5f57", "#febc2e", "#28c840"];
  for (const [index, color] of colors.entries()) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + index * 14, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Mark image failed to load"));
    image.src = src;
  });
}