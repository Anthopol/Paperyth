import type { Metadata } from "next";
import Link from "next/link";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getEntitlements, periodResetsAt, usageNow, type CounterKey } from "@/lib/entitlements";
import { storageUsed, MB } from "@/lib/audio/storage";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Usage" };

const COUNTERS: { key: CounterKey; label: string }[] = [
  { key: "syntheses_per_day", label: "Research today" },
  { key: "syntheses_per_month", label: "Research this month" },
  { key: "quiz_generations_per_day", label: "New quizzes today" },
  { key: "uploads_per_month", label: "PDF uploads this month" },
  { key: "ai_requests_per_day", label: "AI requests today" },
];

function Meter({ label, used, max, sub }: { label: string; used: number; max: number; sub?: string }) {
  const unlimited = max < 0;
  const pct = unlimited || max === 0 ? 0 : Math.min(100, Math.round((used / max) * 100));
  const tone = pct >= 100 ? "bg-destructive" : pct >= 80 ? "bg-warn" : "bg-cite";
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="font-mono text-xs">
          {used.toLocaleString()} / {unlimited ? "∞" : max.toLocaleString()}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={unlimited ? undefined : max} aria-valuenow={used}>
        <div className={`h-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      {sub && <p className="meta">{sub}</p>}
    </div>
  );
}

export default async function UsagePage() {
  const { userId } = await requireSession();
  const supabase = await createClient();
  const dayStart = new Date(new Date().toISOString().slice(0, 10)).toISOString();
  const [ent, used, bytes, { data: calls }, payments] = await Promise.all([
    getEntitlements(userId),
    Promise.all(COUNTERS.map((c) => usageNow(userId, c.key))),
    storageUsed(supabase, userId),
    supabase.from("llm_usage").select("provider, task, ok, tokens_in, tokens_out").eq("user_id", userId).gte("created_at", dayStart).limit(5000),
    getSetting("payments_enabled"),
  ]);
  const byProvider = new Map<string, { calls: number; failed: number; tokens: number }>();
  for (const c of (calls ?? []) as { provider: string; ok: boolean; tokens_in: number; tokens_out: number }[]) {
    const x = byProvider.get(c.provider) ?? { calls: 0, failed: 0, tokens: 0 };
    x.calls++;
    if (!c.ok) x.failed++;
    x.tokens += (c.tokens_in ?? 0) + (c.tokens_out ?? 0);
    byProvider.set(c.provider, x);
  }
  const fmtReset = (d: Date) => d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <h2 className="font-serif text-xl">Your limits</h2>
        <div className="space-y-4">
          {COUNTERS.map((c, i) => (
            <Meter key={c.key} label={c.label} used={used[i]} max={ent[c.key]} sub={`resets ${fmtReset(periodResetsAt(c.key.endsWith("_per_month") ? "month" : "day"))}`} />
          ))}
          <Meter label="Saved audio" used={Math.round((bytes / MB) * 10) / 10} max={ent.cloud_audio_mb} sub="MB · audio made on your device is free; this is only what you saved to the cloud" />
        </div>
        <p className="meta">
          longest synthesis: {ent.max_length} · podcast mode: {ent.podcast_mode ? "on" : "off"} · public pages: {ent.public_pages ? "on" : "off"}
        </p>
        {payments && (
          <Link href="/pricing" className="text-sm underline underline-offset-2">
            Need more? See plans
          </Link>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-serif text-xl">AI attempts today</h2>
        <p className="text-sm text-muted-foreground">
          One AI request (counted in your allowance above) can try several free models before one answers. Every try is listed here, so these numbers are higher than your request count.
          “Busy, moved on” means that model said no (rate limited, overloaded or unreachable) and Paperyth tried the next one, at no cost to you.
        </p>
        {byProvider.size === 0 ? (
          <p className="meta">no AI calls yet today</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {[...byProvider.entries()].map(([p, x]) => (
              <li key={p} className="flex items-center justify-between px-3 py-2 text-sm">
                <span className="font-mono">{p}</span>
                <span className="meta">
                  {x.calls} tries · {x.calls - x.failed} answered{x.failed ? ` · ${x.failed} busy, moved on` : ""} · {x.tokens.toLocaleString()} tokens
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="meta">
        Default level and length are on the <Link href="/settings" className="underline">Profile</Link> tab.
      </p>
    </div>
  );
}
