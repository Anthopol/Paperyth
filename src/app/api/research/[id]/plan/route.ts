import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { planBodySchema } from "@/lib/validation/research";
import { planPrompt, planSchema } from "@/lib/llm/prompts/plan";
import { aiForUser } from "@/lib/llm/user-call";
import { runStep } from "@/lib/research/step";
import { getJob, resetFrom } from "@/lib/research/jobs";

export const maxDuration = 60;

/**
 * POST without a body: the AI writes the search plan (cached on the collection: re-running returns it).
 * POST { plan }: saves the researcher's edited plan and resets search/rank so discovery re-runs.
 */
export const POST = withUser<{ id: string }>(async ({ req, supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const body = await parseBody(req, planBodySchema);

  if (body.plan) {
    const job = await getJob(supabase, id);
    const steps = resetFrom(job?.steps ?? [], "search");
    await supabase.from("collections").update({ plan: body.plan, status: "discovering" }).eq("id", id);
    await supabase.from("jobs").update({ steps: steps.map((s) => (s.name === "plan" ? { ...s, status: "done" } : s)), status: "pending" }).eq("collection_id", id);
    return json({ plan: body.plan, edited: true });
  }
  if (col.plan) return json({ plan: col.plan, cached: true });

  const plan = await runStep(supabase, id, "plan", async () => {
    const r = await aiForUser(user.id, {
      task: "plan",
      messages: planPrompt({ topic: col.topic, thesis: col.thesis, yearFrom: col.year_from, yearTo: col.year_to }),
      schema: planSchema,
      maxTokens: 900,
    });
    const plan = { ...r.data, queries: r.data.queries.slice(0, 5) };
    await supabase.from("collections").update({ plan, status: "discovering" }).eq("id", id);
    return { result: plan, detail: `${plan.queries.length} queries` };
  });
  return json({ plan });
});
