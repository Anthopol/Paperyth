/**
 * Citation tokens. Sections may cite ONLY with [[P3]] or [[P3,P7]], where P3 is
 * a local alias mapped to a paper in the collection (collection_papers.alias).
 */
export const ALIAS_RE = /^P\d{1,3}$/;
export const TOKEN_RE = /\[\[([^\[\]]*)\]\]/g;

export type ParsedToken = { raw: string; start: number; end: number; aliases: string[]; malformed: boolean };

export function parseTokens(text: string): ParsedToken[] {
  const out: ParsedToken[] = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    const parts = m[1].split(/[,;]/).map((s) => s.trim().toUpperCase()).filter(Boolean);
    const aliases = parts.filter((p) => ALIAS_RE.test(p));
    out.push({ raw: m[0], start: m.index!, end: m.index! + m[0].length, aliases, malformed: parts.length === 0 || aliases.length !== parts.length });
  }
  return out;
}

export function formatToken(aliases: string[]) {
  return `[[${aliases.join(",")}]]`;
}

/** All aliases cited in a text. */
export function citedAliases(text: string): Set<string> {
  const s = new Set<string>();
  for (const t of parseTokens(text)) t.aliases.forEach((a) => s.add(a));
  return s;
}
