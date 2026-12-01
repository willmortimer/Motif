import { create } from "zustand";

import type { FitMode } from "./artboard/types.ts";
import type { GalleryArgValue } from "./types.ts";

export type DesignWorkspaceTab = "design" | "construct" | "inspect" | "evaluate";

export type CompareChoice = "left" | "right";

export interface ComparePreferenceRecord {
  left: string;
  right: string;
  choice: CompareChoice;
  createdAt?: string;
}

/**
 * Gallery chrome selection + viewport pan/zoom for the artboard.
 */
export interface GalleryViewportState {
  designId: string | null;
  variantId: string | null;
  workspaceTab: DesignWorkspaceTab;
  selectedConstructionNodeId: string | null;
  argOverridesBySelector: Readonly<Record<string, Record<string, GalleryArgValue>>>;
  zoom: number;
  panX: number;
  panY: number;
  fitMode: FitMode;
  guidesH: readonly number[];
  guidesV: readonly number[];
  comparePreferences: readonly ComparePreferenceRecord[];
  setSelection: (designId: string | null, variantId: string | null) => void;
  setWorkspaceTab: (tab: DesignWorkspaceTab) => void;
  setSelectedConstructionNodeId: (nodeId: string | null) => void;
  setArgOverride: (
    selector: string,
    key: string,
    value: GalleryArgValue,
  ) => void;
  setZoom: (zoom: number) => void;
  setPan: (panX: number, panY: number) => void;
  setFitMode: (fitMode: FitMode) => void;
  setGuides: (horizontal: readonly number[], vertical: readonly number[]) => void;
  hydrateComparePreferences: (records: readonly ComparePreferenceRecord[]) => void;
  recordComparePreference: (
    left: string,
    right: string,
    choice: CompareChoice,
  ) => void;
  resetViewport: () => void;
}

const defaultViewport = {
  zoom: 1,
  panX: 0,
  panY: 0,
  fitMode: "canvas" as const,
  guidesH: [] as const,
  guidesV: [] as const,
};

const DEFAULT_MOTIF_SERVICE_URL = "http://127.0.0.1:4781";

type ComparePreferencesResponse = {
  schemaVersion?: number;
  preferences?: ComparePreferenceRecord[];
};

function preferencesUrl(): string {
  const envRecord =
    typeof import.meta !== "undefined" && typeof import.meta.env === "object"
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const fromEnv = envRecord?.MOTIF_SERVICE_URL;
  if (fromEnv !== undefined && fromEnv.trim().length > 0) {
    return `${fromEnv.replace(/\/$/, "")}/api/v1/preferences`;
  }
  if (typeof window !== "undefined") {
    return "/api/v1/preferences";
  }
  return `${DEFAULT_MOTIF_SERVICE_URL}/api/v1/preferences`;
}

function parseComparePreferencesResponse(
  body: unknown,
): readonly ComparePreferenceRecord[] | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }
  const record = body as ComparePreferencesResponse;
  if (!Array.isArray(record.preferences)) {
    return undefined;
  }
  return record.preferences.filter(
    (entry): entry is ComparePreferenceRecord =>
      typeof entry === "object" &&
      entry !== null &&
      typeof entry.left === "string" &&
      typeof entry.right === "string" &&
      (entry.choice === "left" || entry.choice === "right"),
  );
}

export async function loadComparePreferencesFromService(): Promise<void> {
  const hydrate = useGalleryViewport.getState().hydrateComparePreferences;
  try {
    const response = await fetch(preferencesUrl());
    if (!response.ok) {
      return;
    }
    const body: unknown = await response.json();
    const preferences = parseComparePreferencesResponse(body);
    if (preferences !== undefined) {
      hydrate(preferences);
    }
  } catch {
    // Keep any in-memory records when the service is unreachable.
  }
}

export const useGalleryViewport = create<GalleryViewportState>((set) => ({
  designId: null,
  variantId: null,
  workspaceTab: "design",
  selectedConstructionNodeId: null,
  argOverridesBySelector: {},
  comparePreferences: [],
  ...defaultViewport,
  setSelection: (designId, variantId) =>
    set((state) => {
      const selectionChanged =
        state.designId !== designId || state.variantId !== variantId;
      return {
        designId,
        variantId,
        ...(selectionChanged ? { selectedConstructionNodeId: null } : {}),
      };
    }),
  setWorkspaceTab: (workspaceTab) => set({ workspaceTab }),
  setSelectedConstructionNodeId: (selectedConstructionNodeId) =>
    set({ selectedConstructionNodeId }),
  setArgOverride: (selector, key, value) =>
    set((state) => {
      const prior = state.argOverridesBySelector[selector] ?? {};
      return {
        argOverridesBySelector: {
          ...state.argOverridesBySelector,
          [selector]: { ...prior, [key]: value },
        },
      };
    }),
  setZoom: (zoom) => set({ zoom }),
  setPan: (panX, panY) => set({ panX, panY }),
  setFitMode: (fitMode) => set({ fitMode }),
  setGuides: (guidesH, guidesV) => set({ guidesH, guidesV }),
  hydrateComparePreferences: (records) =>
    set((state) => ({
      comparePreferences:
        state.comparePreferences.length === 0
          ? records
          : state.comparePreferences,
    })),
  recordComparePreference: (left, right, choice) => {
    void (async () => {
      try {
        const response = await fetch(preferencesUrl(), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ left, right, choice }),
        });
        if (response.ok) {
          const body: unknown = await response.json();
          const preferences = parseComparePreferencesResponse(body);
          if (preferences !== undefined) {
            set({ comparePreferences: preferences });
            return;
          }
        }
      } catch {
        // Fall back to session-only storage below.
      }
      set((state) => ({
        comparePreferences: [...state.comparePreferences, { left, right, choice }],
      }));
    })();
  },
  resetViewport: () => set(defaultViewport),
}));