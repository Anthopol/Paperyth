import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const MB = 1024 * 1024;

/** Bytes of saved recordings (cloud audio) for a user. */
export async function storageUsed(db: SupabaseClient, userId: string) {
  const { data } = await db.from("audio_assets").select("size_bytes").eq("user_id", userId).not("storage_path", "is", null);
  return ((data ?? []) as { size_bytes: number }[]).reduce((s, r) => s + (r.size_bytes ?? 0), 0);
}
