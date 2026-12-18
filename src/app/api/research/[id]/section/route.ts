import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { runStep } from "@/lib/research/step";
import { aiForUser } from "@/lib/llm/user-call";
import { sectionPrompt, splitSectionOutput, WORDS_PER_SECTION } from "@/lib/llm/prompts/section";
import { describeReport, validateSection } from "@/lib/citations/validate";
import { loadSources, noteCompact, sourcesForSection, type SectionRecord, type ValidationReport } from "@/lib/synthesis/service";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;

/**
 * Writes the next pending section (one per call) from the relevant notes only.
 * The output is validated: unknown aliases are removed, and a section with too
 * many bad citations or uncited claims is regenerated once with the report.
 */
export const POST = withUser<{ id: string }>(async ({ supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const { data: s } = await supabase.from("syntheses").select("id, title, sections, validation_report").eq("collection_id", id).maybeSingle();
  if (!s) throw new HttpError(409, "outline_missing", "Make the outline first");
  const syn = s as { id: string; title: string; sections: SectionRecord[]; validation_report: ValidationReport | null };
  const sections = syn.sections;
  const next = sections.find((x) => x.status !== "done");
  if (!next) return json({ done: sections.length, total: sections.length, remaining: 0 });

  const result = await runStep(supabase, id, "sections", async () => {
    const sources = await loadSources(supabase, id, { withNotes: true });
    const picked = sourcesForSection(next, sources);
    const allowed = new Set(picked.map((p) => p.alias));
    const prev = sections[next.index - 1];
    const base = {
      title: syn.title,
      n: next.index + 1,
      total: sections.length,
      heading: next.heading,
      purpose: next.purpose,
      level: col.level,
      thesis: col.thesis,
      sources: picked.map((p) => ({ alias: p.alias, surname: p.label.replace(/ \(.*\)$/, ""), year: p.year, title: p.title, basis: p.basis, noteCompact: noteCompact(p.note) })),
      prevSummary: prev?.summary ?? "",
      targetWords: WORDS_PER_SECTION[col.length],
    };
    const write = async (report?: string) => {
      const r = await aiForUser(user.id, { task: "section", messages: sectionPrompt({ ...base, validationReport: report }), maxTokens: Math.round(base.targetWords * 2.2) + 300, temperature: 0.5 });
      const { body, summary } = splitSectionOutput(r.data);
      return { ...validateSection(body, allowed), summary };
    };

    let out = await write();
    let regenerated = false;
    if (out.report.needsRegeneration) {
      const second = await write(describeReport(out.report));
      regenerated = true;
      // keep the better attempt
      if (second.report.validRefs > 0 && second.report.invalidRatio <= out.report.invalidRatio) out = second;
    }

    const updated = sections.map((x) => (x.index === next.index ? { ...x, status: "done" as const, ai_text: out.text, summary: out.summary, aliases: [...allowed] } : x));
    const report: ValidationReport = { sections: { ...(syn.validation_report?.sections ?? {}), [next.index]: { ...out.report, regenerated } }, final: syn.validation_report?.final };
    const { error } = await supabase.from("syntheses").update({ sections: updated, validation_report: report }).eq("id", syn.id);
    if (error) throw error;
    const done = updated.filter((x) => x.status === "done").length;
    return {
      result: { done, total: updated.length, remaining: updated.length - done, regenerated },
      progress: { done, total: updated.length },
      done: done === updated.length,
      detail: `${done}/${updated.length} sections`,
    };
  });
  return json(result);
});
