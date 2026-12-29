/** "~18 min read" at about 230 words a minute. Shared by server and client pages. */
export function readingMinutes(words: number | null | undefined): number | null {
  return words ? Math.max(1, Math.round(words / 230)) : null;
}
