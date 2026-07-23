/**
 * BrandLab mark geometry ported into the Motif brand-identity example.
 * Source of truth for paths: Tilde BrandLab `concepts.mjs` (read-only).
 * Kept in the example — not Motif core.
 */

export const SIGNAL_INCOMING =
  "M 142 600 C 252 378 364 376 486 508 C 554 582 602 624 650 620";
export const SIGNAL_OUTGOING = "M 650 620 C 720 614 772 516 874 400";

export const DIRECTORY_WAVE =
  "M 142 600 C 250 380 370 380 490 510 C 610 640 700 650 880 390";
/** Exact t=0.45 subdivision of the second cubic in DIRECTORY_WAVE. */
export const DIRECTORY_OUTGOING =
  "M 644.71 598.93 C 709.225 594.325 781 533 880 390";
export const DIRECTORY_PORTAL = "M 591 740 L 756 300";

export interface SignalMarkOptions {
  foreground: string;
  signal: string;
  monochrome?: boolean;
}

export interface DirectoryMarkOptions {
  foreground: string;
  background: string;
  outgoing: string;
  /** When null/undefined and showPortal is false, renders cut-threshold. */
  portal: string | null;
  showPortal: boolean;
  monochrome?: boolean;
}

/** Home Signal mark fragments in normalized 1024×1024 space. */
export function drawSignalMark(options: SignalMarkOptions): string {
  const foreground = options.foreground;
  const signal = options.monochrome ? foreground : options.signal;
  return [
    `<path d="${SIGNAL_INCOMING}" fill="none" stroke="${foreground}" stroke-width="84" stroke-linecap="butt" stroke-linejoin="round"/>`,
    `<circle cx="142" cy="600" r="42" fill="${foreground}"/>`,
    `<path d="${SIGNAL_OUTGOING}" fill="none" stroke="${signal}" stroke-width="84" stroke-linecap="butt" stroke-linejoin="round"/>`,
    `<circle cx="874" cy="400" r="42" fill="${signal}"/>`,
  ].join("\n");
}

/** Home Directory mark fragments in normalized 1024×1024 space. */
export function drawDirectoryMark(options: DirectoryMarkOptions): string {
  const foreground = options.foreground;
  const outgoing = options.monochrome ? foreground : options.outgoing;
  const portal = options.monochrome ? foreground : options.portal;
  const layers = [
    `<path d="${DIRECTORY_WAVE}" fill="none" stroke="${foreground}" stroke-width="80" stroke-linecap="round" stroke-linejoin="round"/>`,
  ];

  if (options.showPortal && portal) {
    layers.push(
      `<path d="${DIRECTORY_PORTAL}" fill="none" stroke="${options.background}" stroke-width="104" stroke-linecap="round"/>`,
      `<path d="${DIRECTORY_PORTAL}" fill="none" stroke="${portal}" stroke-width="50" stroke-linecap="round"/>`,
      `<path d="${DIRECTORY_OUTGOING}" fill="none" stroke="${outgoing}" stroke-width="80" stroke-linecap="butt" stroke-linejoin="round"/>`,
      `<circle cx="880" cy="390" r="40" fill="${outgoing}"/>`,
    );
  } else {
    layers.push(
      `<path d="${DIRECTORY_OUTGOING}" fill="none" stroke="${outgoing}" stroke-width="80" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<path d="${DIRECTORY_PORTAL}" fill="none" stroke="${options.background}" stroke-width="104" stroke-linecap="round"/>`,
    );
  }

  return layers.join("\n");
}

export function markDocument(
  title: string,
  description: string,
  body: string,
): string {
  // Motif svg-string adapter requires the payload to start with <svg.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" role="img" aria-labelledby="title description">
  <title id="title">${title}</title>
  <desc id="description">${description}</desc>
${body}
</svg>
`;
}
