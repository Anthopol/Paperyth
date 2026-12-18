import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ensureProfile } from "@/lib/auth/onboard";
import type { Profile } from "@/lib/api";

export function supabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export type Session = {
  userId: string;
  email: string | null;
  sessionId: string | null;
  aal: string | null;
  profile: Profile;
};

/** For server components: the signed-in user and profile, or a redirect. Cached per request. */
export const requireSession = cache(async (): Promise<Session> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const c = data?.claims as { sub?: string; email?: string; session_id?: string; aal?: string } | undefined;
  if (!c?.sub) redirect("/sign-in");
  const load = () =>
    supabase
      .from("profiles")
      .select("id, email, display_name, username, role, suspended, default_level, default_length")
      .eq("id", c.sub!)
      .maybeSingle();
  let { data: profile } = await load();
  if (!profile) {
    const r = await ensureProfile({ id: c.sub, email: c.email ?? null });
    if (!r.ok) redirect(`/auth/signout?error=${r.reason}`);
    ({ data: profile } = await load());
    if (!profile) redirect("/auth/signout?error=session");
  }
  if ((profile as Profile).suspended) redirect("/auth/signout?error=suspended");
  return { userId: c.sub, email: c.email ?? null, sessionId: c.session_id ?? null, aal: c.aal ?? null, profile: profile as Profile };
});

/** Signed-in user or null (for public pages that adapt when signed in). */
export async function optionalUserId(): Promise<string | null> {
  if (!supabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return (data?.claims?.sub as string | undefined) ?? null;
}
