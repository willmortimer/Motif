import type { CompareChoice, ComparePreferenceRecord } from "../store.ts";

/**
 * Latest recorded preference for an exact left/right selector pair (order matters).
 */
export function findComparePreferenceForPair(
  records: readonly ComparePreferenceRecord[],
  left: string,
  right: string,
): ComparePreferenceRecord | undefined {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const entry = records[index];
    if (entry === undefined) {
      continue;
    }
    if (entry.left === left && entry.right === right) {
      return entry;
    }
  }
  return undefined;
}

export function winningSelectorForPreference(
  preference: ComparePreferenceRecord,
): string {
  return preference.choice === "left" ? preference.left : preference.right;
}

export function formatCompareChoiceLabel(choice: CompareChoice): string {
  return choice === "left" ? "Left" : "Right";
}