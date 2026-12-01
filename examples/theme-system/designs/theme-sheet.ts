import { buildThemeSheet, paletteRolesFromIdentity } from "@motif/theme";

import identity from "./kage.identity.ts";

/** Host-ready CSS custom properties (brand-scoped, not gallery chrome). */
export const kageThemeSheet = buildThemeSheet(paletteRolesFromIdentity(identity));