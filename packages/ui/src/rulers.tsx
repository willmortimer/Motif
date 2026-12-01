import type { CSSProperties } from "react";

export interface RulerTick {
  readonly position: number;
  readonly label: string;
}

export interface RulerProps {
  orientation: "horizontal" | "vertical";
  length: number;
  thickness?: number;
  ticks: readonly RulerTick[];
  className?: string;
}

const baseTick = "absolute text-[9px] leading-none text-paper-faint font-mono";

export function Ruler({
  orientation,
  length,
  thickness = 24,
  ticks,
  className,
}: RulerProps) {
  const isHorizontal = orientation === "horizontal";
  const shellStyle: CSSProperties = isHorizontal
    ? { width: length, height: thickness, left: thickness }
    : { width: thickness, height: length, top: thickness };

  const shellClass = [
    "pointer-events-none absolute z-20 border-line bg-ink-soft/95",
    isHorizontal ? "border-b top-0" : "border-r left-0",
    typeof className === "string" ? className : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={shellClass} style={shellStyle}>
      {ticks.map((tick) => {
        const style: CSSProperties = isHorizontal
          ? {
              left: tick.position,
              top: 0,
              height: thickness,
              borderLeft: "1px solid rgb(232 236 244 / 0.22)",
              paddingLeft: 2,
              paddingTop: 4,
            }
          : {
              top: tick.position,
              left: 0,
              width: thickness,
              borderTop: "1px solid rgb(232 236 244 / 0.22)",
              paddingTop: 2,
              paddingLeft: 4,
              writingMode: "vertical-rl",
            };
        return (
          <span key={`${tick.position}-${tick.label}`} className={baseTick} style={style}>
            {tick.label}
          </span>
        );
      })}
    </div>
  );
}