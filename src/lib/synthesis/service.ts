import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PaperNote } from "@/lib/llm/prompts/note";
import type { Outline } from "@/lib/llm/prompts/outline";
import type { AliasInfo } from "@/lib/citations/render";
import { authorsFromText, citeName, surname } from "@/lib/research/format";
import type { SectionValidation } from "@/lib/citations/validate";

export type Source = AliasInfo & {
  title: string;
  authors: { name: string }[];
  basis: "full text" | "abstract only" | "uploaded document";
  note: PaperNote | null;
  venue: string | null;
  doi: string | null;
  oaUrl: string | null;
};

type Row = {
  alias: string;
  paper_id: string | null;
  document_id: string | null;
  is_abstract_only: boolean;
  papers: { id: string; title: string; authors: { name: string }[]; year: number | null; venue: string | null; doi: string | null; oa_url: string | null; has_fulltext: boolean } | null;
  user_documents: { id: string; title: string; authors: string | null; year: number | null } | null;
};

/** Kept papers of a collection with their notes, keyed by alias. */
export async function loadSources(db: SupabaseClient, collectionId: string, opts: { withNotes?: boolean } = {}): Promise<Map<string, Source>> {
  const { data } = await db
    .from("collection_papers")
    .select("alias, paper_id, document_id, is_abstract_only, papers(id, title, authors, year, venue, doi, oa_url, has_fulltext), user_documents(id, title, authors, year)")
    .eq("collection_id", collectionId)
    .eq("status", "kept");
  const rows = (data ?? []) as unknown as Row[];

  const notes = new Map<string, PaperNote>();
  if (opts.withNotes) {
    const pids = rows.map((r) => r.paper_id).filter((x): x is string => Boolean(x));
    const dids = rows.map((r) => r.document_id).filter((x): x is string => Boolean(x));
    if (pids.length) {
      const { data: pn } = await createAdminClient().from("paper_notes").select("paper_id, note").in("paper_id", pids);
      for (const n of (pn ?? []) as { paper_id: string; note: PaperNote }[]) notes.set(n.paper_id, n.note);
    }
    if (dids.length) {
      const { data: dn } = await db.from("document_notes").select("document_id, note").in("document_id", dids);
      for (const n of (dn ?? []) as { document_id: string; note: PaperNote }[]) notes.set(n.document_id, n.note);
    }
  }

  const map = new Map<string, Source>();
  for (const r of rows) {
    const p = r.papers;
    const d = r.user_documents;
    const authors = p ? (p.authors ?? []) : authorsFromText(d?.authors);
    const year = p?.year ?? d?.year ?? null;
    const name = citeName(authors);
    map.set(r.alias, {
      alias: r.alias,
      paperId: r.paper_id,
      documentId: r.document_id,
      label: `${name} (${year ?? "n.d."})`,
      surname: authors[0] ? surname(authors[0].name) : name,
      year,
      abstractOnly: Boolean(r.is_abstract_only),
      uploaded: Boolean(r.document_id),
      title: p?.title ?? d?.title ?? "Untitled",
      authors,
      basis: r.document_id ? "uploaded document" : r.is_abstract_only ? "abstract only" : "full text",
      note: notes.get(r.paper_id ?? r.document_id ?? "") ?? null,
      venue: p?.venue ?? null,
      doi: p?.doi ?? null,
      oaUrl: p?.oa_url ?? null,
    });
  }
  return map;
}

export function sortAliases(a: string, b: string) {
  return Number(a.slice(1)) - Number(b.slice(1));
}

/** One line per paper for the outline prompt. */
export function notesCompact(sources: Map<string, Source>, maxPerPaper = 420): string {
  return [...sources.values()]
    .sort((a, b) => sortAliases(a.alias, b.alias))
    .map((s) => {
      const n = s.note;
      const summary = n ? `${n.main_argument} Findings: ${n.findings.slice(0, 3).join("; ")}` : "(no note)";
      return `${s.alias} | ${s.year ?? "n.d."} | ${citeName(s.authors)} | "${s.title}" | ${s.basis} | ${summary.slice(0, maxPerPaper)}`;
    })
    .join("\n");
}

export function noteCompact(n: PaperNote | null, max = 900): string {
  if (!n) return "(no note available)";
  return JSON.stringify({
    argument: n.main_argument,
    method: n.method,
    findings: n.findings,
    position: n.position_in_debate,
    limitations: n.limitations,
  }).slice(0, max);
}

/** Outline sections may only reference aliases that exist. */
export function cleanOutline(outline: Outline, allowed: Set<string>): Outline {
  const keep = (as: string[]) => [...new Set(as.map((a) => a.toUpperCase().trim()).filter((a) => allowed.has(a)))];
  return {
    title: outline.title.trim(),
    sections: outline.sections.map((s) => ({ ...s, heading: s.heading.trim(), aliases: keep(s.aliases) })),
    timeline: outline.timeline.map((t) => ({ ...t, aliases: keep(t.aliases) })),
  };
}

/**
 * Sources for one section: its outline aliases; if the outline gave none (or
 * very few), the best-matching notes by word overlap with heading + purpose.
 */
export function sourcesForSection(section: { heading: string; purpose: string; aliases: string[] }, sources: Map<string, Source>, min = 3, max = 8): Source[] {
  const picked = section.aliases.map((a) => sources.get(a)).filter((s): s is Source => Boolean(s));
  if (picked.length >= min) return picked.slice(0, max);
  const words = new Set(`${section.heading} ${section.purpose}`.toLowerCase().split(/\W+/).filter((w) => w.length > 3));
  const scored = [...sources.values()]
    .filter((s) => !picked.includes(s))
    .map((s) => {
      const hay = `${s.title} ${s.note?.main_argument ?? ""} ${s.note?.findings.join(" ") ?? ""}`.toLowerCase();
      let score = 0;
      for (const w of words) if (hay.includes(w)) score++;
      return { s, score };
    })
    .sort((a, b) => b.score - a.score);
  return [...picked, ...scored.map((x) => x.s)].slice(0, Math.max(min, Math.min(max, picked.length + 4)));
}

export type SectionRecord = {
  index: number;
  heading: string;
  purpose: string;
  aliases: string[];
  status: "pending" | "done";
  ai_text?: string;
  summary?: string;
  validation?: SectionValidation & { regenerated: boolean };
};

export type ValidationReport = {
  sections: Record<string, SectionValidation & { regenerated: boolean }>;
  final?: { removedAliases: string[]; citedAliases: string[]; uncitedPapers: string[] };
};
