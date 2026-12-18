import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getSetting } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/auth/session";
import { Logo } from "@/components/shell/logo";
import { Pricing } from "@/features/billing/pricing";

export const metadata: Metadata = { title: "Plans and pricing" };

/** Public pricing page. It doesn't exist while payments are switched off. */
export default async function PricingPage() {
  if (!supabaseConfigured() || !(await getSetting("payments_enabled"))) notFound();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const uid = (data?.claims as { sub?: string } | undefined)?.sub ?? null;
  let currentPlan: string | null = null;
  if (uid) {
    const { data: up } = await supabase.from("user_plans").select("plan_id").eq("user_id", uid).maybeSingle();
    currentPlan = (up as { plan_id?: string } | null)?.plan_id ?? "free";
  }
  return (
    <div className="min-h-dvh">
      <header className="flex h-12 items-center justify-between border-b px-4">
        <Logo href={uid ? "/research/new" : "/"} />
        <Link href={uid ? "/settings/billing" : "/sign-in?next=/pricing"} className="font-mono text-xs text-muted-foreground hover:text-foreground">
          {uid ? "billing" : "sign in"}
        </Link>
      </header>
      <main id="main" className="mx-auto max-w-5xl space-y-6 px-4 py-10">
        <div>
          <p className="kicker">plans</p>
          <h1 className="mt-1 font-serif text-3xl md:text-4xl">More research, more listening</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">Every plan cites only real papers. Paid plans raise your daily limits and unlock more storage.</p>
        </div>
        <Pricing signedIn={Boolean(uid)} currentPlan={currentPlan} />
      </main>
    </div>
  );
}
