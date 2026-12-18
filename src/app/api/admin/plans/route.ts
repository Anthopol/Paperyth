import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { planSchema } from "@/lib/validation/admin";
import { HttpError } from "@/lib/errors";

/** Plans with their prices and how many users are on each. */
export const GET = withAdmin(async ({ db }) => {
  const [{ data: plans }, { data: prices }, { data: members }] = await Promise.all([
    db.from("plans").select("*").order("sort"),
    db.from("plan_prices").select("*"),
    db.from("user_plans").select("plan_id").limit(100_000),
  ]);
  const count = new Map<string, number>();
  for (const m of (members ?? []) as { plan_id: string }[]) count.set(m.plan_id, (count.get(m.plan_id) ?? 0) + 1);
  return json({
    plans: ((plans ?? []) as { id: string }[]).map((p) => ({ ...p, users: count.get(p.id) ?? 0, prices: ((prices ?? []) as { plan_id: string }[]).filter((x) => x.plan_id === p.id) })),
  });
});

export const POST = withAdmin(async ({ req, db, audit }) => {
  const body = await parseBody(req, planSchema);
  const { data: exists } = await db.from("plans").select("id").eq("id", body.id).maybeSingle();
  if (exists) throw new HttpError(409, "exists", "A plan with this id exists");
  const { data, error } = await db.from("plans").insert(body).select("*").single();
  if (error) throw error;
  await audit("plan.created", body.id, body);
  return json({ plan: data }, 201);
});
