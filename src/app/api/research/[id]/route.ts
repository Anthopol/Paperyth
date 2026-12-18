import { z } from "zod";
import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { getJob } from "@/lib/research/jobs";
import { PAPER_PUBLIC_COLUMNS } from "@/lib/research/papers";

type P = { id: string };

/** Full pipeline state for the research screen: collection, job, papers, synthesis summary. */
export const GET = withUser<P>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  const collection = await loadCollection(supabase, id);
  const [job, cps, syn] = await Promise.all([
    getJob(supabase, id),
    supabase
      .from("collection_papers")
      .select(`alias, status, reason, score, is_cornerstone, is_abstract_only, paper_id, document_id, papers(${PAPER_PUBLIC_COLUMNS}), user_documents(id, title, authors, year)`)
      .eq("collection_id", id)
      .order("created_at"),
    supabase.from("syntheses").select("id, title, sections, outline, word_count, visibility, public_slug, updated_at").eq("collection_id", id).maybeSingle(),
  ]);
  void supabase.from("collections").update({ last_opened_at: new Date().toISOString() }).eq("id", id).then(() => undefined);
  return json({ collection, job, papers: cps.data ?? [], synthesis: syn.data ?? null });
});

const patchSchema = z.object({
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  thesis: z.string().max(1500).nullable().optional(),
});

export const PATCH = withUser<P>(async ({ req, supabase, params }) => {
  const id = parseParams(params.id, uuid);
  await loadCollection(supabase, id);
  const body = await parseBody(req, patchSchema);
  const patch: Record<string, unknown> = {};
  if (body.tags) patch.tags = [...new Set(body.tags.map((t) => t.toLowerCase()))];
  if (body.thesis !== undefined) patch.thesis = body.thesis;
  const { error } = await supabase.from("collections").update(patch).eq("id", id);
  if (error) throw error;
  return json({ ok: true });
});

export const DELETE = withUser<P>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  await loadCollection(supabase, id);
  const { error } = await supabase.from("collections").delete().eq("id", id);
  if (error) throw error;
  return json({ ok: true });
});
