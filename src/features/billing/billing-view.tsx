"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { toastError } from "@/lib/browser/upgrade";
import { Button, buttonVariants } from "@/components/ui/button";
import { money } from "./pricing";

import { confirmDialog } from "@/components/confirm-dialog";
type Billing = {
  plan: { id: string; name: string; description: string | null };
  status: string;
  currentPeriodEnd: string | null;
  subscription: { gateway: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean; past_due_since: string | null; manageable: boolean } | null;
  payments: { id: string; reference: string; gateway: string; amount_minor: number | null; currency: string | null; status: string; created_at: string }[];
};

const date = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—");

export function BillingView() {
  const [data, setData] = useState<Billing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api<Billing>("/api/billing")
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function cancel() {
    if (!data) return;
    const ok = await confirmDialog({
      title: `Cancel ${data.plan.name}?`,
      body: `You keep it until ${date(data.subscription?.current_period_end ?? data.currentPeriodEnd)}, then move to Free.`,
      confirmLabel: "Cancel subscription",
      cancelLabel: "Keep it",
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api("/api/billing/cancel", { body: {} });
      toast.success("Canceled. Your plan stays until the end of the period.");
      load();
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }
  async function manage() {
    setBusy(true);
    try {
      const r = await api<{ url: string }>("/api/billing/portal", { body: {} });
      window.open(r.url, "_blank", "noopener");
    } catch (e) {
      toastError(e);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <p className="meta">loading billing…</p>;

  const sub = data.subscription;
  const paid = data.plan.id !== "free";
  const ending = paid && (data.status === "canceled" || sub?.cancel_at_period_end);
  return (
    <div className="space-y-6">
      <section className="space-y-3 rounded-lg border p-4">
        <p className="kicker">current plan</p>
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="font-serif text-2xl">{data.plan.name}</h2>
          {paid && <span className="meta">{data.status === "past_due" ? "payment overdue" : ending ? `ends ${date(data.currentPeriodEnd)}` : `renews ${date(data.currentPeriodEnd)}`}</span>}
        </div>
        {data.status === "past_due" && (
          <p role="alert" className="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm">
            Your last renewal payment failed. Update your card to keep {data.plan.name}; otherwise you move to Free when the grace period ends.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Link href="/pricing" className={buttonVariants({ variant: paid ? "outline" : "default", size: "sm" })}>
            {paid ? "Change plan" : "See plans"}
          </Link>
          {sub?.manageable && (
            <Button size="sm" variant="outline" onClick={manage} disabled={busy}>
              Update card
            </Button>
          )}
          {paid && sub && !ending && (
            <Button size="sm" variant="ghost" onClick={cancel} disabled={busy}>
              Cancel subscription
            </Button>
          )}
        </div>
      </section>
      <section className="space-y-2">
        <h2 className="font-serif text-xl">Payments</h2>
        {data.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  {["date", "amount", "status", "reference"].map((h) => (
                    <th key={h} className="px-3 py-2 font-mono text-[11px] font-normal tracking-wide text-muted-foreground uppercase">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2">{date(p.created_at)}</td>
                    <td className="px-3 py-2 font-mono">{p.amount_minor !== null ? money(p.amount_minor, p.currency ?? "NGN") : "—"}</td>
                    <td className="px-3 py-2 text-xs">{p.status}</td>
                    <td className="px-3 py-2 font-mono text-xs">{p.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="meta">Receipts are also emailed to you.</p>
      </section>
    </div>
  );
}
