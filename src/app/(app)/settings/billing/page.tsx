import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSetting } from "@/lib/settings";
import { BillingView } from "@/features/billing/billing-view";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingPage() {
  if (!(await getSetting("payments_enabled"))) notFound();
  return <BillingView />;
}
