import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

let admin: SupabaseClient | undefined;

/**
 * Service-role client. Bypasses RLS — use ONLY in server code, and only for the
 * shared caches (papers, paper_notes, paper_links), jobs bookkeeping, usage,
 * admin routes after the admin guard, and billing webhooks.
 */
export function createAdminClient(): SupabaseClient {
  if (!admin) {
    admin = createClient(env.supabaseUrl(), env.supabaseServiceKey(), {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
