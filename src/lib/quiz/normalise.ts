/** Case, spacing and punctuation don't matter when comparing answers. Shared by the browser and the server. */
export function normalise(s: string) {
  return s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
