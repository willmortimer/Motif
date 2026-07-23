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
    <div class="controls-row">
      <span class="controls-label">Background</span>
      <div class="segmented">
        {MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            class={background === mode.id ? "segment active" : "segment"}
            onClick={() => onBackgroundChange(mode.id)}
          >
            {mode.label}
          </button>
        ))}
      </div>
      {background === "custom" ? (
        <input
          type="color"
          value={customColor}
          onInput={(event) =>
            onCustomColorChange((event.currentTarget as HTMLInputElement).value)
          }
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

export function ActualSizeToggle({ actualSize, onChange }: ActualSizeToggleProps) {
  return (
    <label class="checkbox">
      <input
        type="checkbox"
        checked={actualSize}
        onChange={(event) =>
          onChange((event.currentTarget as HTMLInputElement).checked)
        }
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

function backgroundStyle(options: PreviewOptions): Record<string, string> {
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
      ? "preview-frame checkerboard"
      : "preview-frame";

  const imageStyle = options.actualSize
    ? { width: `${width}px`, height: `${height}px` }
    : undefined;

  return (
    <div class={frameClass} style={backgroundStyle(options)}>
      <img
        src={src}
        alt={alt}
        style={imageStyle}
        class="preview-image"
        onLoad={onLoad}
      />
    </div>
  );
}
