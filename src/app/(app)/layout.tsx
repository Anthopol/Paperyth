import { AppShell } from "@/components/shell/app-shell";
import { SetupNotice } from "@/components/shell/setup-notice";
import { requireSession, supabaseConfigured } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured()) return <SetupNotice />;
  const session = await requireSession();
  const supabase = await createClient();
  // Users who turned on two-factor must pass it before using the app.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal1" && aal.nextLevel === "aal2") redirect("/auth/mfa");
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return (
    <AppShell
      user={{
        name: session.profile.display_name ?? session.email ?? "Researcher",
        email: session.email,
        isAdmin: session.profile.role === "admin",
      }}
      unread={count ?? 0}
    >
      {children}
    </AppShell>
  );
}
