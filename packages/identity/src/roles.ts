/** Explicit responsive mark roles (design selectors). */
export const MARK_ROLES = ["primary", "secondary", "mono", "small"] as const;

export type MarkRole = (typeof MARK_ROLES)[number];

/** Identity wordmark roles — design selectors, not id/tag heuristics. */
export const WORDMARK_ROLES = ["primary", "secondary", "mono", "small"] as const;

export type WordmarkRole = (typeof WORDMARK_ROLES)[number];

const MARK_ROLE_SET = new Set<string>(MARK_ROLES);
const WORDMARK_ROLE_SET = new Set<string>(WORDMARK_ROLES);

export function isMarkRole(role: string): role is MarkRole {
  return MARK_ROLE_SET.has(role);
}

export function isWordmarkRole(role: string): role is WordmarkRole {
  return WORDMARK_ROLE_SET.has(role);
}