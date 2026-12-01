import {
  isSvgOptimizeProfile,
  SVG_OPTIMIZE_PROFILES,
  type SvgOptimizeProfile,
} from "@motif/renderer";

export { SVG_OPTIMIZE_PROFILES, isSvgOptimizeProfile, type SvgOptimizeProfile };

/** High-level export kinds that map onto Motif SVGO profiles. */
export const EXPORT_PROFILE_KINDS = [
  "editable-source",
  "logo",
  "favicon",
  "component",
  "board",
  "archive",
] as const;

export type ExportProfileKind = (typeof EXPORT_PROFILE_KINDS)[number];

const KIND_TO_PROFILE: Record<ExportProfileKind, SvgOptimizeProfile> = {
  "editable-source": "editable-master",
  logo: "production-logo",
  favicon: "favicon",
  component: "embedded-component",
  board: "board",
  archive: "archival",
};

/**
 * Select an SVGO profile for an export kind or pass through a profile name.
 * Canonical design modules are never selected as write targets — profiles only
 * name how a *copy* of SVG text is optimized.
 */
export function selectOptimizeProfile(
  kindOrProfile: ExportProfileKind | SvgOptimizeProfile | string,
): SvgOptimizeProfile {
  if (isSvgOptimizeProfile(kindOrProfile)) {
    return kindOrProfile;
  }
  if ((EXPORT_PROFILE_KINDS as readonly string[]).includes(kindOrProfile)) {
    return KIND_TO_PROFILE[kindOrProfile as ExportProfileKind];
  }
  throw new Error(
    `Unknown export profile kind "${kindOrProfile}". Expected one of: ${[
      ...EXPORT_PROFILE_KINDS,
      ...SVG_OPTIMIZE_PROFILES,
    ].join(", ")}`,
  );
}
