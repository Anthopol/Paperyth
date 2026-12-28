import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureFulltext } from "./fulltext";
import { aiForUser } from "@/lib/llm/user-call";
import { notePrompt, noteSchema, type PaperNote, type NoteBasis } from "@/lib/llm/prompts/note";
import { authorLine } from "./format";

/** A note for a paper without any text: no AI call, modest claims. */
function stubNote(title: string): PaperNote {
  return {
    main_argument: `Only the title is available: "${title}".`,
    context: "",
    method: "",
    findings: ["No abstract or full text was available, so no findings can be stated."],
    key_terms: [],
    position_in_debate: "",
    limitations: "Based on the title alone.",
    why_it_matters: "",
    basis: "abstract_only",
  };
}

/**
 * Structured note for a shared paper. Generated once and cached globally in
 * paper_notes (service role); every user and collection reuses it.
 * Returns {cached:true} when no AI call was made.
 */
export async function ensurePaperNote(paperId: string, userId: string): Promise<{ note: PaperNote; cached: boolean }> {
  const admin = createAdminClient();
  const { data: hit } = await admin.from("paper_notes").select("note").eq("paper_id", paperId).maybeSingle();
  if (hit) return { note: (hit as { note: PaperNote }).note, cached: true };

  const started = Date.now();
  const { data: p } = await admin.from("papers").select("*").eq("id", paperId).maybeSingle();
  if (!p) throw new Error("paper not found");
  const paper = p as { id: string; title: string; authors: { name: string }[]; year: number | null; venue: string | null; abstract: string | null; oa_url: string | null; has_fulltext: boolean; fulltext: string | null; fulltext_tried_at?: string | null };

  // Open access: read the PDF once (cached for everyone) so the note is built on the whole paper.
  const full = await ensureFulltext(admin, paper);
  if (full) Object.assign(paper, { has_fulltext: true, fulltext: full });
  const text = paper.has_fulltext && paper.fulltext ? paper.fulltext : paper.abstract;
  let note: PaperNote;
  let model = "none";
  if (!text) {
    note = stubNote(paper.title);
  } else {
    const basis: NoteBasis = paper.has_fulltext && paper.fulltext ? "full text" : "abstract only";
    const r = await aiForUser(userId, {
      task: "note",
      messages: notePrompt({ title: paper.title, authors: authorLine(paper.authors), year: paper.year, venue: paper.venue, basis, text }),
      schema: noteSchema,
      maxTokens: 1400,
      budgetMs: Math.max(20_000, 52_000 - (Date.now() - started)), // the PDF read already used part of the route's minute
    });
    // The basis is a fact we know — don't let the model overstate it.
    note = { ...r.data, basis: basis === "full text" ? "full_text" : "abstract_only" };
    model = `${r.provider}/${r.model}`;
  }
  await admin.from("paper_notes").upsert({ paper_id: paperId, note, model }, { onConflict: "paper_id", ignoreDuplicates: true });
  return { note, cached: false };
}

/** Note for a private upload, cached in document_notes under the owner's RLS. */
export async function ensureDocumentNote(db: SupabaseClient, documentId: string, userId: string): Promise<{ note: PaperNote; cached: boolean }> {
  const { data: hit } = await db.from("document_notes").select("note").eq("document_id", documentId).maybeSingle();
  if (hit) return { note: (hit as { note: PaperNote }).note, cached: true };
  const { data: d } = await db.from("user_documents").select("id, title, authors, year, text").eq("id", documentId).maybeSingle();
  if (!d) throw new Error("document not found");
  const doc = d as { title: string; authors: string | null; year: number | null; text: string };
  const r = await aiForUser(userId, {
    task: "note",
    messages: notePrompt({ title: doc.title, authors: doc.authors ?? "Unknown", year: doc.year, venue: null, basis: "uploaded document", text: doc.text }),
    schema: noteSchema,
    maxTokens: 1400,
  });
  const note: PaperNote = { ...r.data, basis: "uploaded" };
  await db.from("document_notes").upsert({ document_id: documentId, user_id: userId, note }, { onConflict: "document_id" });
  return { note, cached: false };
}

/** Writes `cites` links between kept papers from their referenced_works (shared cache). */
export async function writeCiteLinks(paperIds: string[]) {
  if (paperIds.length < 2) return 0;
  const admin = createAdminClient();
  const { data } = await admin.from("papers").select("id, openalex_id, referenced_works").in("id", paperIds);
  const rows = (data ?? []) as { id: string; openalex_id: string | null; referenced_works: string[] | null }[];
  const byOa = new Map(rows.filter((r) => r.openalex_id).map((r) => [r.openalex_id!, r.id]));
  const links: { source_id: string; target_id: string; kind: string; weight: number }[] = [];
  for (const r of rows) {
    for (const w of r.referenced_works ?? []) {
      const target = byOa.get(w);
      if (target && target !== r.id) links.push({ source_id: r.id, target_id: target, kind: "cites", weight: 1 });
    }
  }
  if (links.length) await admin.from("paper_links").upsert(links, { onConflict: "source_id,target_id,kind", ignoreDuplicates: true });
  return links.length;
}
