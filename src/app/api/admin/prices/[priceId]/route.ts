import { json, parseBody, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { pricePatchSchema } from "@/lib/validation/admin";
import { HttpError } from "@/lib/errors";

type P = { priceId: string };

export const PATCH = withAdmin<P>(async ({ req, db, params, audit }) => {
  const id = parseParams(params.priceId, uuid);
  const body = await parseBody(req, pricePatchSchema);
  const { data, error } = await db.from("plan_prices").update(body).eq("id", id).select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, "not_found");
  await audit("price.updated", id, body);
  return json({ price: data });
});

export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  const id = parseParams(params.priceId, uuid);
  const { data } = await db.from("plan_prices").select("*").eq("id", id).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  await db.from("plan_prices").delete().eq("id", id);
  await audit("price.deleted", id, data as Record<string, unknown>);
  return json({ ok: true });
});
