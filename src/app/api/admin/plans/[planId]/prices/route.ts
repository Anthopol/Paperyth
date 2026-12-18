import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { priceSchema } from "@/lib/validation/admin";
import { HttpError } from "@/lib/errors";

export const POST = withAdmin<{ planId: string }>(async ({ req, db, params, audit }) => {
  const body = await parseBody(req, priceSchema);
  const { data: plan } = await db.from("plans").select("id").eq("id", params.planId).maybeSingle();
  if (!plan) throw new HttpError(404, "not_found", "No such plan");
  const { data, error } = await db.from("plan_prices").insert({ ...body, plan_id: params.planId }).select("*").single();
  if (error) throw error;
  await audit("price.created", params.planId, body);
  return json({ price: data }, 201);
});
