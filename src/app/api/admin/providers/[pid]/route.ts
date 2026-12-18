import { json, parseBody, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { providerPatchSchema } from "@/lib/validation/admin";
import { clearProviderCache } from "@/lib/llm/config";
import { HttpError } from "@/lib/errors";

type P = { pid: string };

/** Enable/disable, priority, tasks, limits, tiers, model, costs. */
export const PATCH = withAdmin<P>(async ({ req, db, params, audit }) => {
  const pid = parseParams(params.pid, uuid);
  const body = await parseBody(req, providerPatchSchema);
  const { data, error } = await db.from("ai_providers").update(body).eq("id", pid).select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, "not_found");
  clearProviderCache();
  await audit("ai_provider.updated", pid, body);
  return json({ provider: data });
});

export const DELETE = withAdmin<P>(async ({ db, params, audit }) => {
  const pid = parseParams(params.pid, uuid);
  const { data } = await db.from("ai_providers").select("provider, model").eq("id", pid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found");
  await db.from("ai_providers").delete().eq("id", pid);
  clearProviderCache();
  await audit("ai_provider.deleted", pid, data as Record<string, unknown>);
  return json({ ok: true });
});
