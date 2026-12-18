import type { Metadata } from "next";
import { Suspense } from "react";
import { BillingCallback } from "@/features/billing/callback";

export const metadata: Metadata = { title: "Payment", robots: { index: false } };

/** Paystack returns here after checkout. Not gated: a payment already made must always be confirmed. */
export default function CallbackPage() {
  return (
    <Suspense fallback={<p className="meta">loading…</p>}>
      <BillingCallback />
    </Suspense>
  );
}
