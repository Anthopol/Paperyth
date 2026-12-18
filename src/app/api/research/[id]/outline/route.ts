import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { runStep } from "@/lib/research/step";
import { updateStep } from "@/lib/research/jobs";
import { aiForUser } from "@/lib/llm/user-call";
import { outlinePrompt, outlineSchema } from "@/lib/llm/prompts/outline";
import { cleanOutline, loadSources, notesCompact, type SectionRecord } from "@/lib/synthesis/service";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;

/** Outline from notes + thesis + level + length. Idempotent: an existing outline is returned as is. */
export const POST = withUser<{ id: string }>(async ({ supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const { data: existing } = await supabase.from("syntheses").select("id, outline, sections").eq("collection_id", id).maybeSingle();
  if ((existing as { outline?: unknown } | null)?.outline) {
    await updateStep(supabase, id, "outline", { status: "done" });
    return json({ synthesisId: (existing as { id: string }).id, cached: true });
  }

  const out = await runStep(supabase, id, "outline", async () => {
    const sources = await loadSources(supabase, id, { withNotes: true });
    if (sources.size < 3) throw new HttpError(409, "too_few", "At least 3 papers are needed");
    const r = await aiForUser(user.id, {
      task: "outline",
      messages: outlinePrompt({ topic: col.topic, thesis: col.thesis, level: col.level, length: col.length, notesCompact: notesCompact(sources) }),
      schema: outlineSchema,
      maxTokens: 2500,
    });
    const outline = cleanOutline(r.data, new Set(sources.keys()));
    const sections: SectionRecord[] = outline.sections.map((s, index) => ({ index, heading: s.heading, purpose: s.purpose, aliases: s.aliases, status: "pending" }));
    const { data: syn, error } = await supabase
      .from("syntheses")
      .upsert({ collection_id: id, user_id: user.id, title: outline.title, outline, sections, validation_report: { sections: {} } }, { onConflict: "collection_id" })
      .select("id")
      .single();
    if (error || !syn) throw error ?? new Error("could not save the outline");
    return { result: { synthesisId: (syn as { id: string }).id, sections: sections.length }, detail: `${sections.length} sections` };
  });
  await updateStep(supabase, id, "sections", { status: "pending", progress: { done: 0, total: out.sections } });
  return json(out);
});
