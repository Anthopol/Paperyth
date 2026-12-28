/**
 * Client-safe helpers for showing what a plan allows. The server enforces the
 * same rules (entitlements.ts); these only decide what to show as locked.
 */
export type Length = "short" | "medium" | "long";
export const LENGTHS: Length[] = ["short", "medium", "long"];
const ORDER: Record<Length, number> = { short: 0, medium: 1, long: 2 };

export function lengthAllowedBy(max: Length, l: Length) {
  return ORDER[l] <= ORDER[max];
}

/** The longest allowed length that doesn't exceed the wanted one. */
export function clampLength(wanted: Length, max: Length): Length {
  return lengthAllowedBy(max, wanted) ? wanted : max;
}

export const NOT_ON_PLAN = "Not on your plan";
