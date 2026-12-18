import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { docToText, wordCount, type JSONNode } from "@/lib/citations/render";
import { HttpError } from "@/lib/errors";

/** Replaces the edited document with the AI original (the original itself is never changed). */
export const POST = withUser<{ id: string }>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  await loadCollection(supabase, id);
  const { data } = await supabase.from("syntheses").select("id, ai_original").eq("collection_id", id).maybeSingle();
  const orig = (data as { ai_original: JSONNode | null } | null)?.ai_original;
  if (!orig) throw new HttpError(404, "not_found", "No AI original to revert to");
  await supabase
    .from("syntheses")
    .update({ doc: orig, plain_text: docToText(orig, "label"), word_count: wordCount(docToText(orig, "none")) })
    .eq("collection_id", id);
  return json({ ok: true, doc: orig });
});
