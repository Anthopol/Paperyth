import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { providerSchema } from "@/lib/validation/admin";
import { clearProviderCache, envModels } from "@/lib/llm/config";

/** AI provider rows with today's usage and the env model each null-model row resolves to. */
export const GET = withAdmin(async ({ db }) => {
  const today = new Date(new Date().toISOString().slice(0, 10)).toISOString();
  const [{ data: rows }, { data: usage }] = await Promise.all([
    db.from("ai_providers").select("*").order("priority"),
    db.from("llm_usage").select("provider, ok").gte("created_at", today).limit(50_000),
  ]);
  const used = new Map<string, { ok: number; failed: number }>();
  for (const u of (usage ?? []) as { provider: string; ok: boolean }[]) {
    const x = used.get(u.provider) ?? { ok: 0, failed: 0 };
    if (u.ok) x.ok++;
    else x.failed++;
    used.set(u.provider, x);
  }
  return json({
    providers: ((rows ?? []) as { provider: string; model: string | null }[]).map((r) => ({ ...r, envModels: r.model ? [] : envModels(r.provider), today: used.get(r.provider) ?? { ok: 0, failed: 0 } })),
  });
});

export const POST = withAdmin(async ({ req, db, audit }) => {
  const body = await parseBody(req, providerSchema);
  const { data, error } = await db.from("ai_providers").insert(body).select("*").single();
  if (error) throw error;
  clearProviderCache();
  await audit("ai_provider.created", (data as { id: string }).id, body);
  return json({ provider: data }, 201);
});
