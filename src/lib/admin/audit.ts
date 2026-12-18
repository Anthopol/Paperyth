import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Every admin mutation is recorded: who, what, on what, with details. */
export async function audit(db: SupabaseClient, adminId: string, action: string, target: string | null, details: Record<string, unknown> = {}) {
  const { error } = await db.from("audit_log").insert({ admin_id: adminId, action, target, details });
  if (error) {
    // an unaudited admin action must not succeed silently
    throw new Error(`audit_log write failed: ${error.message}`);
  }
}
