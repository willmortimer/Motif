import type { IdentityDefinition } from "@motif/contracts";

/** Authoring input for {@link defineIdentity}; serializes to {@link IdentityDefinition}. */
export interface DefineIdentityInput {
  readonly id: string;
  readonly title: string;
  /**
   * Mark roles (`primary`, `secondary`, `mono`, `small`) → design selectors.
   */
  readonly marks?: Readonly<Partial<Record<import("./roles.ts").MarkRole, string>>>;
  /** Wordmark roles → design selectors (identity references, not gallery heuristics). */
  readonly wordmarks?: Readonly<
    Partial<Record<import("./roles.ts").WordmarkRole, string>>
  >;
  readonly lockups?: Readonly<Record<string, string>>;
  /** Named palette roles (hex or css colors) stored on the identity contexts map. */
  readonly paletteRoles: Readonly<Record<string, string>>;
  /** Theme axis names (orthogonal scheme × mode × accent bundles). */
  readonly themeAxes: {
    readonly default: string;
    readonly available: readonly string[];
  };
  /** Non-palette placement contexts (e.g. product surface keys). */
  readonly contexts?: Readonly<Record<string, string>>;
  readonly exportProfiles?: Readonly<Record<string, string>>;
}

export type { IdentityDefinition };