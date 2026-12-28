import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireSession, supabaseConfigured } from "@/lib/auth/session";
import { SetupNotice } from "@/components/shell/setup-notice";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkAdmin } from "@/lib/admin/guard";
import { getSetting } from "@/lib/settings";
import { AdminShell } from "@/features/admin/admin-shell";
import { AdminVerify } from "@/features/admin/admin-verify";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · Paperyth" }, robots: { index: false } };

/** /admin: role admin + second factor (aal2) or a live step-up. Non-admins get a 404. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured()) return <SetupNotice />;
  const session = await requireSession();
  if (session.profile.role !== "admin") notFound();
  const supabase = await createClient();
  const db = createAdminClient();
  const check = await checkAdmin({ id: session.userId, aal: session.aal, sessionId: session.sessionId }, session.profile.role, db);
  if (!check.ok) {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const hasFactors = ((factors?.all ?? []) as { status: string }[]).some((f) => f.status === "verified");
    return <AdminVerify hasFactors={hasFactors} emailFallback={await getSetting("admin_email_fallback")} />;
  }
  const { count } = await db.from("recovery_codes").select("id", { count: "exact", head: true }).eq("user_id", session.userId).is("used_at", null);
  return (
    <AdminShell via={check.via} needsRecovery={(count ?? 0) === 0} selfId={session.userId}>
      {children}
    </AdminShell>
  );
}
