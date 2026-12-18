import { json, parseParams, uuid } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { clearProviderCache, loadProviderConfigs } from "@/lib/llm/config";
import { router } from "@/lib/llm";
import { HttpError } from "@/lib/errors";

export const maxDuration = 30;

/** "Test call": one tiny request to this provider row only. */
export const POST = withAdmin<{ pid: string }>(async ({ db, params, user, audit }) => {
  const pid = parseParams(params.pid, uuid);
  clearProviderCache();
  const configs = await loadProviderConfigs(db);
  const target = configs.find((c) => c.id === pid || c.id.startsWith(`${pid}#`));
  if (!target) throw new HttpError(400, "no_model", "No model for this row: set one here or in the provider's *_MODEL env var");
  const started = Date.now();
  const r = await router.callLLM({ task: "test", messages: [{ role: "user", content: "Reply with the single word OK." }], onlyConfigId: target.id, aiTier: "paid_first", maxTokens: 16, userId: user.id });
  const ms = Date.now() - started;
  await audit("ai_provider.tested", pid, { status: r.status, model: target.model });
  if (r.status === "ok") return json({ ok: true, provider: r.provider, model: r.model, reply: r.text.slice(0, 200), ms });
  return json({ ok: false, status: r.status, error: r.status === "failed" ? r.error : `rate limited until ${r.retryAfter.toISOString()}`, errors: r.errors, ms });
});
