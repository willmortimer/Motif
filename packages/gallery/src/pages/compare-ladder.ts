export const COMPARE_LADDER_STEPS = [16, 32, "native"] as const;

export type CompareLadderStep = (typeof COMPARE_LADDER_STEPS)[number];

export function ladderLabel(step: CompareLadderStep): string {
  return step === "native" ? "Native" : `${step}px`;
}

/** Pixel dimensions for actual-size ladder previews (longest edge capped for 16/32). */
export function ladderFrameDimensions(
  nativeWidth: number,
  nativeHeight: number,
  step: CompareLadderStep,
): { width: number; height: number } {
  if (step === "native") {
    return { width: nativeWidth, height: nativeHeight };
  }
  const longest = Math.max(nativeWidth, nativeHeight);
  if (longest <= 0) {
    return { width: step, height: step };
  }
  const scale = step / longest;
  return {
    width: nativeWidth * scale,
    height: nativeHeight * scale,
  };
}