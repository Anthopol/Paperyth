import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/** Defaults used when a key is missing from app_settings. */
export const SETTING_DEFAULTS = {
  payments_enabled: false,
  invite_only: true,
  grace_days: 3,
  /** Days an invite code stays usable after it is sent (re-sending renews it). */
  invite_expiry_days: 14,
  passkeys_enabled: true,
  admin_email_fallback: false,
  active_gateways: ["paystack"] as string[],
  default_level: "professional" as "beginner" | "professional",
  default_length: "long" as "short" | "medium" | "long",
  flag_podcast_mode: true,
  flag_public_pages: true,
  flag_uploads: true,
  flag_semantic_search: true,
};

export type Settings = typeof SETTING_DEFAULTS;
export type SettingKey = keyof Settings;

const TTL_MS = 60_000;
let cache: { at: number; value: Settings } | null = null;

export function clearSettingsCache() {
  cache = null;
}

export async function getSettings(): Promise<Settings> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value: Settings = { ...SETTING_DEFAULTS };
  try {
    const { data } = await createAdminClient().from("app_settings").select("key, value");
    for (const row of (data ?? []) as { key: string; value: unknown }[]) {
      if (row.key in value) (value as Record<string, unknown>)[row.key] = row.value;
    }
  } catch {
    // DB not reachable: fall back to defaults.
  }
  cache = { at: Date.now(), value };
  return value;
}

export async function getSetting<K extends SettingKey>(key: K): Promise<Settings[K]> {
  return (await getSettings())[key];
}

export async function setSetting(key: string, value: unknown) {
  const { error } = await createAdminClient()
    .from("app_settings")
    .upsert({ key, value, updated_at: new Date().toISOString() });
  if (error) throw error;
  clearSettingsCache();
}
