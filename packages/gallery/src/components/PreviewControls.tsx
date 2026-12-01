import type { CSSProperties } from "react";
import { Tabs } from "@motif/ui";

import type { BackgroundMode, PreviewOptions } from "../types.ts";

interface BackgroundToggleProps {
  background: BackgroundMode;
  customColor: string;
  onBackgroundChange: (mode: BackgroundMode) => void;
  onCustomColorChange: (color: string) => void;
}

const MODES: Array<{ id: BackgroundMode; label: string }> = [
  { id: "transparent", label: "Transparent" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "custom", label: "Custom" },
];

export function BackgroundToggle({
  background,
  customColor,
  onBackgroundChange,
  onCustomColorChange,
}: BackgroundToggleProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-[0.85rem] text-paper-muted">Background</span>
      <Tabs.Root
        value={background}
        onValueChange={(value) => {
          if (
            value === "transparent" ||
            value === "light" ||
            value === "dark" ||
            value === "custom"
          ) {
            onBackgroundChange(value);
          }
        }}
      >
        <Tabs.List aria-label="Preview background">
          {MODES.map((mode) => (
            <Tabs.Tab key={mode.id} value={mode.id}>
              {mode.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.Root>
      {background === "custom" ? (
        <input
          type="color"
          value={customColor}
          onChange={(event) => onCustomColorChange(event.currentTarget.value)}
          aria-label="Custom background color"
        />
      ) : null}
    </div>
  );
}

interface ActualSizeToggleProps {
  actualSize: boolean;
  onChange: (value: boolean) => void;
}

export function ActualSizeToggle({
  actualSize,
  onChange,
}: ActualSizeToggleProps) {
  return (
    <label className="inline-flex items-center gap-2 text-[0.9rem]">
      <input
        type="checkbox"
        checked={actualSize}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      Actual size
    </label>
  );
}

interface PreviewFrameProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  options: PreviewOptions;
  onLoad?: () => void;
}

function backgroundStyle(options: PreviewOptions): CSSProperties {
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

export function PreviewFrame({
  src,
  alt,
  width,
  height,
  options,
  onLoad,
}: PreviewFrameProps) {
  const frameClass =
    options.background === "transparent"
      ? "preview-frame checkerboard flex min-h-[180px] items-center justify-center p-4"
      : "preview-frame flex min-h-[180px] items-center justify-center p-4";

  const imageStyle: CSSProperties | undefined = options.actualSize
    ? { width: `${width}px`, height: `${height}px` }
    : undefined;

  return (
    <div className={frameClass} style={backgroundStyle(options)}>
      <img
        src={src}
        alt={alt}
        style={imageStyle}
        className={
          options.actualSize
            ? "preview-image"
            : "preview-image max-h-[220px] max-w-full object-contain"
        }
        onLoad={onLoad}
      />
    </div>
  );
}
