/** ts_headline marks hits with <b>…</b>; split into parts instead of rendering HTML (the text is user content). */
export function headlineParts(h: string | null | undefined): { text: string; hit: boolean }[] {
  if (!h) return [];
  const out: { text: string; hit: boolean }[] = [];
  const re = /<b>(.*?)<\/b>/g;
  let last = 0;
  for (const m of h.matchAll(re)) {
    if (m.index! > last) out.push({ text: h.slice(last, m.index), hit: false });
    out.push({ text: m[1], hit: true });
    last = m.index! + m[0].length;
  }
  if (last < h.length) out.push({ text: h.slice(last), hit: false });
  return out.map((p) => ({ ...p, text: p.text.replace(/<\/?b>/g, "") })).filter((p) => p.text);
}
