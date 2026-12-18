"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { api } from "@/lib/browser/api";
import { buttonVariants } from "@/components/ui/button";

type State = { kind: "checking" } | { kind: "ok" } | { kind: "failed"; message: string };

/** Paystack sends the user back with ?reference=… (and ?trxref=…); we verify it server-side. */
export function BillingCallback() {
  const params = useSearchParams();
  const reference = params.get("reference") ?? params.get("trxref");
  const [state, setState] = useState<State>(reference ? { kind: "checking" } : { kind: "failed", message: "No payment reference in the link." });

  useEffect(() => {
    if (!reference) return;
    let live = true;
    api<{ ok: boolean }>("/api/billing/verify", { body: { reference } })
      .then((r) => live && setState(r.ok ? { kind: "ok" } : { kind: "failed", message: "The payment wasn't completed. You haven't been charged for this attempt." }))
      .catch((e: Error) => live && setState({ kind: "failed", message: e.message }));
    return () => {
      live = false;
    };
  }, [reference]);

  return (
    <div className="space-y-4 rounded-lg border p-6" aria-live="polite">
      {state.kind === "checking" && (
        <>
          <p className="kicker">checking payment</p>
          <p className="font-serif text-xl">Confirming with Paystack…</p>
          <p className="meta">ref {reference}</p>
        </>
      )}
      {state.kind === "ok" && (
        <>
          <CheckCircle2 className="size-8 text-ok" aria-hidden />
          <p className="font-serif text-2xl">You&apos;re all set.</p>
          <p className="text-sm text-muted-foreground">Your new plan is active now. A receipt is on its way to your email.</p>
          <div className="flex gap-2">
            <Link href="/research/new" className={buttonVariants()}>
              Start research
            </Link>
            <Link href="/settings/billing" className={buttonVariants({ variant: "outline" })}>
              Billing
            </Link>
          </div>
        </>
      )}
      {state.kind === "failed" && (
        <>
          <XCircle className="size-8 text-destructive" aria-hidden />
          <p className="font-serif text-2xl">Payment not confirmed</p>
          <p className="text-sm text-muted-foreground">{state.message}</p>
          <p className="text-sm text-muted-foreground">If money left your account, it will show here within a few minutes once Paystack tells us.</p>
          <div className="flex gap-2">
            <Link href="/pricing" className={buttonVariants()}>
              Back to plans
            </Link>
            <Link href="/settings/billing" className={buttonVariants({ variant: "outline" })}>
              Billing
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
