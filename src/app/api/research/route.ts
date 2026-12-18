import { json, parseBody, withUser } from "@/lib/api";
import { createResearchSchema } from "@/lib/validation/research";
import { consumeOrThrow, getEntitlements, lengthAllowed } from "@/lib/entitlements";
import { HttpError } from "@/lib/errors";
import { initialSteps } from "@/lib/research/jobs";

/** Creates a research collection + its job. Counts toward the user's syntheses limits. */
export const POST = withUser(async ({ req, supabase, user }) => {
  const body = await parseBody(req, createResearchSchema);
  const ent = await getEntitlements(user.id);
  if (!lengthAllowed(ent, body.length)) {
    throw new HttpError(403, "feature_disabled", `Your plan allows up to "${ent.max_length}" length`, { feature: "max_length" });
  }
  await consumeOrThrow(user.id, "syntheses_per_day");
  await consumeOrThrow(user.id, "syntheses_per_month");

  const { data: col, error } = await supabase
    .from("collections")
    .insert({
      user_id: user.id,
      topic: body.topic,
      thesis: body.thesis || null,
      year_from: body.yearFrom ?? null,
      year_to: body.yearTo ?? null,
      level: body.level,
      length: body.length,
      status: "discovering",
      last_opened_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error || !col) throw error ?? new Error("insert failed");
  const id = (col as { id: string }).id;
  const { error: jobErr } = await supabase.from("jobs").insert({ collection_id: id, user_id: user.id, steps: initialSteps(), status: "pending" });
  if (jobErr) throw jobErr;
  return json({ id }, 201);
});
