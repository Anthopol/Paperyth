import { json, parseParams, uuid, withUser } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensurePaperNote } from "@/lib/research/notes";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;

export const GET = withUser<{ id: string }>(async ({ params }) => {
  const id = parseParams(params.id, uuid);
  const { data } = await createAdminClient().from("paper_notes").select("note, model, created_at").eq("paper_id", id).maybeSingle();
  return json({ note: (data as { note: unknown } | null)?.note ?? null });
});

/** Structured brief for a paper, from the global cache when possible. */
export const POST = withUser<{ id: string }>(async ({ supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const { data: paper } = await supabase.from("papers").select("id").eq("id", id).maybeSingle();
  if (!paper) throw new HttpError(404, "not_found", "Paper not found");
  return json(await ensurePaperNote(id, user.id));
});
