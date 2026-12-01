import { create } from "zustand";

import type { FitMode } from "./artboard/types.ts";
import type { GalleryArgValue } from "./types.ts";

export type DesignWorkspaceTab = "design" | "construct" | "inspect" | "evaluate";

export type CompareChoice = "left" | "right";

export interface ComparePreferenceRecord {
  left: string;
  right: string;
  choice: CompareChoice;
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
  recordComparePreference: (left, right, choice) =>
    set((state) => ({
      comparePreferences: [...state.comparePreferences, { left, right, choice }],
    })),
  resetViewport: () => set(defaultViewport),
}));
