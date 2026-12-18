/**
 * Annotation anchors survive edits: they store text offsets in the flattened
 * document plus the quoted text and some context. If the text at the stored
 * offsets no longer matches, the quote is searched for and the occurrence whose
 * surrounding text best matches prefix/suffix wins.
 */
export type Anchor = { from: number; to: number; quote: string; prefix: string; suffix: string };

export const CONTEXT = 32;

export function makeAnchor(text: string, from: number, to: number): Anchor {
  return {
    from,
    to,
    quote: text.slice(from, to),
    prefix: text.slice(Math.max(0, from - CONTEXT), from),
    suffix: text.slice(to, to + CONTEXT),
  };
}

function commonSuffixLen(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}
function commonPrefixLen(a: string, b: string) {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

export function resolveAnchor(text: string, a: Anchor): { from: number; to: number } | null {
  if (!a.quote) return null;
  if (text.slice(a.from, a.to) === a.quote) return { from: a.from, to: a.to };
  let best: { from: number; score: number } | null = null;
  for (let i = text.indexOf(a.quote); i !== -1; i = text.indexOf(a.quote, i + 1)) {
    const pre = text.slice(Math.max(0, i - CONTEXT), i);
    const suf = text.slice(i + a.quote.length, i + a.quote.length + CONTEXT);
    // context match first, closeness to the old position as a tie-breaker
    const score = commonSuffixLen(pre, a.prefix) + commonPrefixLen(suf, a.suffix) - Math.abs(i - a.from) / 100_000;
    if (!best || score > best.score) best = { from: i, score };
  }
  return best ? { from: best.from, to: best.from + a.quote.length } : null;
}
