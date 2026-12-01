export interface GuideLineProps {
  orientation: "horizontal" | "vertical";
  position: number;
  length: number;
  thickness?: number;
}

export function GuideLine({
  orientation,
  position,
  length,
  thickness = 24,
}: GuideLineProps) {
  if (orientation === "horizontal") {
    return (
      <div
        className="pointer-events-none absolute z-10 border-t border-accent/70"
        style={{
          left: thickness,
          width: length,
          top: position,
        }}
        aria-hidden
      />
    );
  }

  return (
    <div
      className="pointer-events-none absolute z-10 border-l border-accent/70"
      style={{
        top: thickness,
        height: length,
        left: position,
      }}
      aria-hidden
    />
  );
}