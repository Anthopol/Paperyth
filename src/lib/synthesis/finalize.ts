import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildDoc, docAliases, docToText, wordCount, type JSONNode } from "@/lib/citations/render";
import { formatToken } from "@/lib/citations/tokens";
import { validateSection } from "@/lib/citations/validate";
import type { Outline } from "@/lib/llm/prompts/outline";
import type { SearchPlan } from "@/lib/llm/prompts/plan";
import { loadSources, type SectionRecord, type ValidationReport } from "./service";

/** Suggested tags from the search plan (no extra AI call). */
export function suggestTags(plan: SearchPlan | null, existing: string[] = [], max = 6): string[] {
  const pool = [...(plan?.concepts ?? []), ...(plan?.academic_terms ?? [])]
    .map((t) => t.toLowerCase().trim().replace(/\s+/g, " "))
    .filter((t) => t.length > 1 && t.length <= 40 && t.split(" ").length <= 3);
  return [...new Set([...existing, ...pool])].slice(0, Math.max(max, existing.length));
}

/** The timeline from the outline as a markdown list with citation tokens. */
export function timelineMarkdown(outline: Outline | null): string | null {
  const items = outline?.timeline ?? [];
  if (!items.length) return null;
  return items.map((t) => `- **${t.period}** — ${t.shift}${t.aliases.length ? ` ${formatToken(t.aliases)}` : ""}`).join("\n");
}

/**
 * Assembles the paper: re-validates every section against ALL kept aliases (final
 * safety net), adds the timeline, builds the TipTap doc, counts words, suggests
 * tags. Idempotent: once ai_original exists it is never rebuilt, so the
 * researcher's edits are never overwritten.
 */
export async function finalizeSynthesis(db: SupabaseClient, collectionId: string) {
  const { data } = await db.from("syntheses").select("id, title, outline, sections, ai_original, doc, validation_report").eq("collection_id", collectionId).single();
  const syn = data as { id: string; title: string; outline: Outline | null; sections: SectionRecord[]; ai_original: JSONNode | null; doc: JSONNode | null; validation_report: ValidationReport | null };
  if (syn.ai_original) return { synthesisId: syn.id, alreadyFinal: true, wordCount: null as number | null };
  if (syn.sections.some((s) => s.status !== "done")) throw new Error("Some sections are not written yet");

  const sources = await loadSources(db, collectionId);
  const allowed = new Set(sources.keys());
  const removed: string[] = [];
  const parts = syn.sections.map((s) => {
    const v = validateSection(s.ai_text ?? "", allowed);
    removed.push(...v.report.removed.map((r) => r.alias));
    return { heading: s.heading, markdown: v.text };
  });
  const tl = timelineMarkdown(syn.outline);
  if (tl) {
    const v = validateSection(tl, allowed);
    removed.push(...v.report.removed.map((r) => r.alias));
    // Insert the timeline before the conclusion when there is one.
    const at = parts.findIndex((p) => /conclu/i.test(p.heading));
    parts.splice(at === -1 ? parts.length : at, 0, { heading: "Timeline: how thinking changed", markdown: v.text });
  }
  const doc = buildDoc(parts, sources);
  const text = docToText(doc, "label");
  const cited = [...docAliases(doc)];
  const { data: col } = await db.from("collections").select("plan, tags").eq("id", collectionId).single();
  const c = col as { plan: SearchPlan | null; tags: string[] | null };
  const tags = suggestTags(c.plan, c.tags ?? []);
  const report: ValidationReport = {
    sections: syn.validation_report?.sections ?? {},
    final: { removedAliases: [...new Set(removed)], citedAliases: cited, uncitedPapers: [...allowed].filter((a) => !cited.includes(a)) },
  };
  const words = wordCount(text);
  const { error } = await db
    .from("syntheses")
    .update({ ai_original: doc, doc: syn.doc ?? doc, plain_text: text, word_count: words, validation_report: report })
    .eq("id", syn.id)
    .is("ai_original", null);
  if (error) throw error;
  await db.from("collections").update({ status: "ready", tags }).eq("id", collectionId);
  return { synthesisId: syn.id, alreadyFinal: false, wordCount: words };
}
