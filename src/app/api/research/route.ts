import { json, parseBody, withUser } from "@/lib/api";
import { createResearchSchema } from "@/lib/validation/research";
import { consumeOrThrow, getEntitlements, lengthAllowed } from "@/lib/entitlements";
import { HttpError } from "@/lib/errors";
import { initialSteps } from "@/lib/research/jobs";

/** Creates a research collection + its job. Counts toward the user's syntheses limits. */
/** A repeat of the same idea within this window returns the first research. */
const DUPLICATE_WINDOW_MS = 60_000;

export const POST = withUser(async ({ req, supabase, user }) => {
  const body = await parseBody(req, createResearchSchema);
  const ent = await getEntitlements(user.id);
  if (!lengthAllowed(ent, body.length)) {
    throw new HttpError(403, "feature_disabled", `Your plan allows up to "${ent.max_length}" length`, { feature: "max_length" });
  }
  // The same idea sent twice within a minute (double click, retry on a flaky
  // network) opens the research already created, without using another credit.
  const { data: recent } = await supabase
    .from("collections")
    .select("id")
    .eq("user_id", user.id)
    .eq("topic", body.topic)
    .gte("created_at", new Date(Date.now() - DUPLICATE_WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1);
  const dup = ((recent ?? []) as { id: string }[])[0];
  if (dup) return json({ id: dup.id, duplicate: true }, 200);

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
      created_at: new Date().toISOString(),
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
