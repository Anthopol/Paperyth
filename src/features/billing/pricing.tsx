"use client";

import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { api } from "@/lib/browser/api";
import { toastError } from "@/lib/browser/upgrade";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Price = { id: string; plan_id: string; gateway: string; currency: string; interval: "month" | "year"; amount_minor: number };
type Ent = Record<string, number | boolean | string>;
type Plan = { id: string; name: string; description: string | null; entitlements: Ent; prices: Price[] };

export function money(minor: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: minor % 100 ? 2 : 0 }).format(minor / 100);
  } catch {
    return `${(minor / 100).toLocaleString()} ${currency}`;
  }
}

const n = (v: unknown, unit: string) => (typeof v === "number" ? (v < 0 ? `Unlimited ${unit}` : `${v.toLocaleString()} ${unit}`) : null);

/** Plain-language lines from entitlements (what a plan gives you). */
function features(e: Ent): string[] {
  return [
    n(e.syntheses_per_day, "syntheses a day"),
    n(e.syntheses_per_month, "syntheses a month"),
    typeof e.max_length === "string" ? `Up to ${e.max_length} syntheses` : null,
    n(e.quiz_generations_per_day, "new quizzes a day"),
    n(e.uploads_per_month, "PDF uploads a month"),
    typeof e.cloud_audio_mb === "number" ? `${e.cloud_audio_mb} MB of saved audio` : null,
    e.podcast_mode ? "Two-voice podcast mode" : null,
    e.public_pages ? "Public pages" : null,
    e.ai_tier === "paid_first" ? "Faster premium AI first" : null,
  ].filter((x): x is string => Boolean(x));
}

export function Pricing({ signedIn, currentPlan }: { signedIn: boolean; currentPlan: string | null }) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [interval, setInterval] = useState<"month" | "year">("month");
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api<{ plans: Plan[] }>("/api/billing/plans")
      .then((r) => setPlans(r.plans))
      .catch((e: Error) => setError(e.message));
  }, []);

  const hasYearly = useMemo(() => plans?.some((p) => p.prices.some((x) => x.interval === "year")), [plans]);

  async function choose(price: Price) {
    if (!signedIn) {
      window.location.assign(new URL(`/sign-in?next=${encodeURIComponent("/pricing")}`, window.location.origin).href);
      return;
    }
    setBusy(price.id);
    try {
      const r = await api<{ url: string }>("/api/billing/checkout", { body: { priceId: price.id } });
      window.location.assign(r.url);
    } catch (e) {
      toastError(e);
      setBusy(null);
    }
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!plans) return <p className="meta">loading plans…</p>;
  if (!plans.length) return <p className="text-sm text-muted-foreground">No plans are on offer right now.</p>;

  return (
    <div className="space-y-6">
      {hasYearly && (
        <div role="radiogroup" aria-label="Billing period" className="inline-flex rounded-md border p-0.5 font-mono text-xs">
          {(["month", "year"] as const).map((i) => (
            <button key={i} type="button" role="radio" aria-checked={interval === i} onClick={() => setInterval(i)} className={cn("rounded px-3 py-1.5", interval === i ? "bg-foreground text-background" : "text-muted-foreground")}>
              {i === "month" ? "monthly" : "yearly"}
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((p) => {
          const price = p.prices.find((x) => x.interval === interval) ?? p.prices.find((x) => x.interval === "month") ?? null;
          const current = (currentPlan ?? "free") === p.id;
          return (
            <section key={p.id} className={cn("flex flex-col rounded-lg border p-5", current && "border-cite")} aria-labelledby={`plan-${p.id}`}>
              <p className="kicker">{current ? "your plan" : p.id === "free" ? "start here" : "plan"}</p>
              <h2 id={`plan-${p.id}`} className="mt-1 font-serif text-2xl">
                {p.name}
              </h2>
              {p.description && <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>}
              <p className="mt-4 font-mono text-2xl">
                {price ? money(price.amount_minor, price.currency) : p.id === "free" ? "0" : "—"}
                {price && <span className="text-sm text-muted-foreground"> / {price.interval}</span>}
              </p>
              <ul className="mt-4 flex-1 space-y-1.5 text-sm">
                {features(p.entitlements).map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-ok" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              <div className="mt-5">
                {current ? (
                  <Button variant="outline" disabled className="w-full">
                    Current plan
                  </Button>
                ) : price ? (
                  <Button className="w-full" pending={busy === price.id} disabled={busy !== null} onClick={() => choose(price)}>
                    {busy === price.id ? "Opening checkout…" : signedIn ? `Choose ${p.name}` : "Sign in to choose"}
                  </Button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
      <p className="meta">Payments are handled by Paystack. You can cancel any time; your plan stays until the end of the paid period.</p>
    </div>
  );
}
