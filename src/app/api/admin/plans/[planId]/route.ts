import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { planPatchSchema } from "@/lib/validation/admin";
import { HttpError } from "@/lib/errors";

type P = { planId: string };
const ID = /^[a-z0-9_-]{2,40}$/;

export const PATCH = withAdmin<P>(async ({ req, db, params, audit }) => {
  if (!ID.test(params.planId)) throw new HttpError(400, "invalid_params");
  const body = await parseBody(req, planPatchSchema);
  if (params.planId === "free" && body.active === false) throw new HttpError(400, "free_required", "The Free plan can't be switched off");
  const { data, error } = await db.from("plans").update(body).eq("id", params.planId).select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, "not_found");
  await audit("plan.updated", params.planId, body);
  return json({ plan: data });
});
