import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { applyCuration } from "@/lib/research/curate";
import { curateSchema } from "@/lib/validation/research";

/** Curation: keep / remove / restore / keep_all / add / upload / confirm. */
export const POST = withUser<{ id: string }>(async ({ req, supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const action = await parseBody(req, curateSchema);
  return json(await applyCuration(supabase, col, user.id, action));
});
