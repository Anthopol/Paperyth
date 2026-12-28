import { json, parseBody, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { userPatchSchema } from "@/lib/validation/admin";
import { getEntitlements, periodStart } from "@/lib/entitlements";
import { HttpError } from "@/lib/errors";

type P = { uid: string };

/** A user's profile, plan, effective limits and today's/this month's usage. */
export const GET = withAdmin<P>(async ({ db, params }) => {
  const uid = parseParams(params.uid, uuid);
  const { data: profile } = await db.from("profiles").select("*").eq("id", uid).maybeSingle();
  if (!profile) throw new HttpError(404, "not_found", "User not found");
  const [{ data: plan }, ent, { data: usage }, syn, { data: plans }] = await Promise.all([
    db.from("user_plans").select("*").eq("user_id", uid).maybeSingle(),
    getEntitlements(uid),
    db
      .from("usage_counters")
      .select("key, period, period_start, used")
      .eq("user_id", uid)
      .in("period_start", [periodStart("day"), periodStart("month")]),
    db.from("syntheses").select("id", { count: "exact", head: true }).eq("user_id", uid),
    db.from("plans").select("id, name").order("sort"),
  ]);
  return json({
    profile,
    plan,
    entitlements: ent,
    usage: usage ?? [],
    syntheses: syn.count ?? 0,
    plans: plans ?? [],
  });
});

/** Change plan, custom limits, suspension or role. Each change is audited. */
export const PATCH = withAdmin<P>(async ({ req, db, user, params, audit }) => {
  const uid = parseParams(params.uid, uuid);
  const body = await parseBody(req, userPatchSchema);
  const { data: profile } = await db
    .from("profiles")
    .select("id, role, suspended")
    .eq("id", uid)
    .maybeSingle();
  if (!profile) throw new HttpError(404, "not_found", "User not found");
  if (uid === user.id && (body.role === "user" || body.suspended === true))
    throw new HttpError(
      400,
      "self_lockout",
      "You can't remove your own admin access or suspend yourself",
    );

  if (body.plan_id !== undefined) {
    const { data: plan } = await db.from("plans").select("id").eq("id", body.plan_id).maybeSingle();
    if (!plan) throw new HttpError(400, "unknown_plan", "No such plan");
  }
  if (body.plan_id !== undefined || body.overrides !== undefined) {
    const patch: Record<string, unknown> = { user_id: uid };
    // A plan the admin grants is active and open-ended (no billing period to lapse).
    if (body.plan_id !== undefined)
      Object.assign(patch, { plan_id: body.plan_id, status: "active", current_period_end: null });
    if (body.overrides !== undefined) patch.overrides = body.overrides;
    const { error } = await db.from("user_plans").upsert(patch, { onConflict: "user_id" });
    if (error) throw error;
    if (body.plan_id !== undefined)
      await audit("user.plan_changed", uid, { plan_id: body.plan_id });
    if (body.overrides !== undefined)
      await audit("user.overrides_set", uid, { overrides: body.overrides });
  }
  if (body.suspended !== undefined || body.role !== undefined) {
    const patch: Record<string, unknown> = {};
    if (body.suspended !== undefined) patch.suspended = body.suspended;
    if (body.role !== undefined) patch.role = body.role;
    const { error } = await db.from("profiles").update(patch).eq("id", uid);
    if (error) throw error;
    if (body.suspended !== undefined)
      await audit(body.suspended ? "user.suspended" : "user.unsuspended", uid);
    if (body.role !== undefined) await audit("user.role_changed", uid, { role: body.role });
  }
  return json({ ok: true });
});
