import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { runStep } from "@/lib/research/step";
import { finalizeSynthesis } from "@/lib/synthesis/finalize";

export const maxDuration = 30;

/** Validates citations, builds references, saves the AI original and the editable doc. */
export const POST = withUser<{ id: string }>(async ({ supabase, params }) => {
  const id = parseParams(params.id, uuid);
  await loadCollection(supabase, id);
  const r = await runStep(supabase, id, "finalize", async () => {
    const out = await finalizeSynthesis(supabase, id);
    return { result: out, detail: out.wordCount ? `${out.wordCount.toLocaleString()} words` : "ready" };
  });
  return json(r);
});
