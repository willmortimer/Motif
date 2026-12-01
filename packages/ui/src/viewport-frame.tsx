import type { CSSProperties, ReactNode } from "react";

export interface ViewportFrameProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /** Accessible label for the viewport region */
  label?: string;
}

export function ViewportFrame({
  children,
  className,
  style,
  label = "Artboard viewport",
}: ViewportFrameProps) {
  const merged = [
    "relative overflow-hidden rounded-[12px] border border-line bg-ink-raised shadow-chrome select-none",
    typeof className === "string" ? className : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      className={merged}
      style={style}
      role="region"
      aria-label={label}
    >
      {children}
    </div>
  );
}