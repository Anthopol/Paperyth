import { ALIAS_RE, formatToken, parseTokens } from "./tokens";

export type SectionValidation = {
  totalRefs: number;
  validRefs: number;
  removed: { alias: string; reason: "not_in_collection" }[];
  malformed: string[];
  invalidRatio: number;
  uncitedClaims: string[];
  needsRegeneration: boolean;
};

const CLAIM = /\b(found|finds|find|argues?|argued|shows?|showed|shown|demonstrat\w*|suggests?|reveal\w*|concludes?|according to|reports?|documents?)\b|\b(1[5-9]\d{2}|20\d{2})\b/i;

/** Lenient repair: single-bracket citations like [P3] or [P3, P4] become proper tokens. */
export function repairSingleBrackets(text: string): string {
  return text.replace(/(?<!\[)\[((?:\s*P\d{1,3}\s*[,;]?)+)\](?!\])/g, (_m, inner: string) => {
    const aliases = inner.split(/[,;]/).map((s) => s.trim().toUpperCase()).filter((s) => ALIAS_RE.test(s));
    return aliases.length ? formatToken(aliases) : _m;
  });
}

function sentences(paragraph: string) {
  return paragraph.split(/(?<=[.!?])\s+(?=[A-Z“"(])/).map((s) => s.trim()).filter(Boolean);
}

/**
 * Validates every citation token in a section against the allowed aliases.
 * Invalid aliases are removed (a token with nothing left is dropped), malformed
 * tokens are dropped, and the section is flagged for regeneration when more than
 * 20% of references were invalid or a claim-like paragraph has no valid citation.
 */
export function validateSection(input: string, allowed: Iterable<string>): { text: string; report: SectionValidation } {
  const allow = new Set([...allowed].map((a) => a.toUpperCase()));
  const text0 = repairSingleBrackets(input);
  const tokens = parseTokens(text0);
  const removed: SectionValidation["removed"] = [];
  const malformed: string[] = [];
  let total = 0;
  let valid = 0;

  let out = "";
  let cursor = 0;
  for (const t of tokens) {
    out += text0.slice(cursor, t.start);
    cursor = t.end;
    const raw = t.raw.slice(2, -2).split(/[,;]/).map((s) => s.trim().toUpperCase()).filter(Boolean);
    if (t.malformed) malformed.push(t.raw);
    const keep: string[] = [];
    for (const a of raw) {
      if (!ALIAS_RE.test(a)) continue;
      total++;
      if (allow.has(a)) {
        if (!keep.includes(a)) keep.push(a);
        valid++;
      } else removed.push({ alias: a, reason: "not_in_collection" });
    }
    if (keep.length) out += formatToken(keep);
    else out = out.replace(/[ \t]+$/, ""); // drop the token and the space before it
  }
  out += text0.slice(cursor);
  out = out.replace(/[ \t]+([.,;:!?])/g, "$1").replace(/\[\[\s*\]\]/g, "");

  const uncitedClaims: string[] = [];
  for (const para of out.split(/\n{2,}/)) {
    const p = para.trim();
    if (!p || p.startsWith("#") || p.startsWith("|")) continue;
    if (parseTokens(p).some((t) => t.aliases.length)) continue;
    const claim = sentences(p).find((s) => CLAIM.test(s));
    if (claim) uncitedClaims.push(claim.slice(0, 200));
  }

  const invalid = total - valid + malformed.length;
  const denom = total + malformed.length;
  const invalidRatio = denom ? invalid / denom : 0;
  return {
    text: out.trim(),
    report: {
      totalRefs: total,
      validRefs: valid,
      removed,
      malformed,
      invalidRatio: Number(invalidRatio.toFixed(3)),
      uncitedClaims,
      needsRegeneration: invalidRatio > 0.2 || uncitedClaims.length > 0,
    },
  };
}

/** A short, model-readable summary of what went wrong (attached to the regeneration prompt). */
export function describeReport(r: SectionValidation): string {
  const parts: string[] = [];
  if (r.removed.length) parts.push(`you cited aliases that are not allowed: ${[...new Set(r.removed.map((x) => x.alias))].join(", ")}`);
  if (r.malformed.length) parts.push(`malformed citation tokens: ${r.malformed.slice(0, 5).join(" ")}`);
  if (r.uncitedClaims.length) parts.push(`claims without a citation, e.g. "${r.uncitedClaims[0]}"`);
  return parts.join("; ") || "none";
}
