import type { JSONNode } from "@/lib/citations/render";

/**
 * Narrator mode (no LLM): the synthesis doc becomes chapters of plain spoken
 * text. Citations are spoken naturally: "according to Adeyemi, writing in 2019"
 * the first time in a paragraph, then just "Adeyemi".
 */
export type Speaker = "A" | "B";
export type Segment = { speaker: Speaker; text: string };
export type Chapter = { heading: string; segments: Segment[] };
export type SpokenSource = { surname: string; year: number | null };

type Inline = { kind: "text"; text: string } | { kind: "cite"; alias: string };

function inlines(n: JSONNode, out: Inline[] = []): Inline[] {
  for (const c of n.content ?? []) {
    if (c.type === "text") out.push({ kind: "text", text: c.text ?? "" });
    else if (c.type === "hardBreak") out.push({ kind: "text", text: " " });
    else if (c.type === "citation") out.push({ kind: "cite", alias: String(c.attrs?.alias ?? "") });
    else inlines(c, out);
  }
  return out;
}

function joinNames(parts: string[]) {
  if (parts.length <= 1) return parts.join("");
  const sep = parts.some((p) => p.includes(",")) ? ", and " : " and ";
  return `${parts.slice(0, -1).join(", ")}${sep}${parts[parts.length - 1]}`;
}

/** One paragraph's inline content → spoken text. `seen` is per paragraph. */
export function speakInlines(items: Inline[], sources: Map<string, SpokenSource>): string {
  const seen = new Set<string>();
  let out = "";
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind === "text") {
      out += it.text;
      continue;
    }
    // group adjacent citations (whitespace between them doesn't break a group)
    const group: string[] = [];
    let j = i;
    while (j < items.length) {
      const x = items[j];
      if (x.kind === "cite") group.push(x.alias);
      else if (x.text.trim() !== "") break;
      j++;
    }
    i = j - 1;
    const firsts: string[] = [];
    const repeats: string[] = [];
    for (const a of group) {
      const s = sources.get(a);
      if (!s) continue;
      if (seen.has(a)) repeats.push(s.surname);
      else {
        seen.add(a);
        firsts.push(s.year ? `${s.surname}, writing in ${s.year}` : s.surname);
      }
    }
    const phrase = [firsts.length ? `according to ${joinNames(firsts)}` : "", repeats.length ? (firsts.length ? `and ${joinNames(repeats)}` : `as ${joinNames(repeats)} ${repeats.length > 1 ? "note" : "notes"}`) : ""]
      .filter(Boolean)
      .join(", ");
    if (phrase) out += `, ${phrase}, `;
  }
  return tidy(out);
}

export function tidy(s: string) {
  return s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*([.;:!?])/g, "$1")
    .replace(/,\s*,/g, ",")
    .replace(/([^.])\.\.(?!\.)/g, "$1.")
    .replace(/\(\s*\)/g, "")
    .replace(/^[,\s]+/, "")
    .trim();
}

function blockTexts(n: JSONNode, sources: Map<string, SpokenSource>, out: string[]) {
  if (n.type === "paragraph") {
    const t = speakInlines(inlines(n), sources);
    if (t) out.push(t);
  } else if (n.type === "bulletList" || n.type === "orderedList" || n.type === "blockquote" || n.type === "listItem") {
    for (const c of n.content ?? []) blockTexts(c, sources, out);
  } else if (n.type === "heading") {
    const t = speakInlines(inlines(n), sources);
    if (t) out.push(t);
  }
}

export function docToChapters(
  doc: JSONNode,
  sources: Map<string, SpokenSource>,
  opts: { title?: string; commentary?: JSONNode | null; commentaryPosition?: "top" | "bottom" } = {},
): Chapter[] {
  const chapters: Chapter[] = [];
  let cur: Chapter = { heading: opts.title ?? "Introduction", segments: opts.title ? [{ speaker: "A", text: tidy(opts.title) + "." }] : [] };
  for (const n of doc.content ?? []) {
    if (n.type === "heading") {
      if (cur.segments.length) chapters.push(cur);
      const h = speakInlines(inlines(n), sources);
      cur = { heading: h, segments: [{ speaker: "A", text: /[.?!]$/.test(h) ? h : `${h}.` }] };
      continue;
    }
    const texts: string[] = [];
    blockTexts(n, sources, texts);
    for (const t of texts) cur.segments.push({ speaker: "A", text: t });
  }
  if (cur.segments.length) chapters.push(cur);
  if (opts.commentary) {
    const texts: string[] = [];
    for (const n of opts.commentary.content ?? []) blockTexts(n, new Map(), texts);
    if (texts.length) {
      const ch: Chapter = { heading: "Researcher's commentary", segments: [{ speaker: "A", text: "Researcher's commentary." }, ...texts.map((text) => ({ speaker: "A" as const, text }))] };
      if (opts.commentaryPosition === "top") chapters.unshift(ch);
      else chapters.push(ch);
    }
  }
  return chapters;
}

type NoteLike = { main_argument: string; context?: string; method?: string; findings: string[]; why_it_matters?: string; limitations?: string };

export function paperChapters(title: string, byline: string, note: NoteLike): Chapter[] {
  const ch = (heading: string, body?: string | null): Chapter | null => (body && body.trim() ? { heading, segments: [{ speaker: "A", text: `${heading}.` }, { speaker: "A", text: tidy(body) }] } : null);
  return [
    { heading: "Overview", segments: [{ speaker: "A" as const, text: tidy(`${title}. ${byline}.`) }, { speaker: "A" as const, text: tidy(note.main_argument) }] },
    ch("Context", note.context),
    ch("Method", note.method),
    ch("Findings", note.findings.join(" ")),
    ch("Why it matters", note.why_it_matters),
    ch("Limitations", note.limitations),
  ].filter((c): c is Chapter => c !== null);
}

/** Plain text of a chapter, used as the podcast prompt input. */
export function chapterText(c: Chapter) {
  return c.segments.map((s) => s.text).join("\n\n");
}

/** Splits text into chunks of whole sentences, each at most `max` chars where possible. */
export function chunkText(text: string, max = 360): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [text];
  const out: string[] = [];
  let buf = "";
  for (const raw of sentences) {
    const s = raw.trim();
    if (!s) continue;
    if (s.length > max) {
      if (buf) out.push(buf);
      buf = "";
      // long sentence: split on commas / spaces
      let rest = s;
      while (rest.length > max) {
        let cut = rest.lastIndexOf(", ", max);
        if (cut < max / 3) cut = rest.lastIndexOf(" ", max);
        if (cut <= 0) cut = max;
        out.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(cut + 1).trim();
      }
      buf = rest;
      continue;
    }
    if (buf && buf.length + 1 + s.length > max) {
      out.push(buf);
      buf = s;
    } else buf = buf ? `${buf} ${s}` : s;
  }
  if (buf) out.push(buf);
  return out;
}

/** Playback items: one per chunk, with its chapter index. */
export type Item = { chapter: number; speaker: Speaker; text: string };

export function toItems(chapters: Chapter[], max = 360): Item[] {
  const items: Item[] = [];
  chapters.forEach((c, ci) => {
    for (const s of c.segments) for (const t of chunkText(s.text, max)) items.push({ chapter: ci, speaker: s.speaker, text: t });
  });
  return items;
}

/** Start time (s) of each chapter given per-item durations. */
export function chapterStarts(items: Pick<Item, "chapter">[], durations: number[], chapterCount: number): number[] {
  const starts = new Array<number>(chapterCount).fill(-1);
  let t = 0;
  items.forEach((it, i) => {
    if (starts[it.chapter] === -1) starts[it.chapter] = t;
    t += durations[i] ?? 0;
  });
  // chapters without items start where the next one does
  for (let i = chapterCount - 1; i >= 0; i--) if (starts[i] === -1) starts[i] = i + 1 < chapterCount ? starts[i + 1] : t;
  return starts.map((s) => Math.round(s * 100) / 100);
}

/** Short stable hash (FNV-1a) used to tell whether a cached script is stale. */
export function hashOf(value: unknown): string {
  const s = typeof value === "string" ? value : JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
