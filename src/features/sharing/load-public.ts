import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseConfigured } from "@/lib/auth/session";
import { toPublic, type PublicSynthesis } from "@/lib/sharing/public";
import { docToText } from "@/lib/citations/render";

/** Loads a published synthesis by slug through the public RPC (works signed out). */
export const loadPublic = cache(async (slug: string): Promise<PublicSynthesis | null> => {
  if (!supabaseConfigured() || !/^[a-z0-9-]{3,80}$/.test(slug)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_public_synthesis", { p_slug: slug });
  return toPublic(data as Record<string, unknown> | null);
});

/** A short-lived link to the published audio (the bucket stays private). */
export async function publicAudioUrl(path: string): Promise<string | null> {
  const { data } = await createAdminClient().storage.from("audio").createSignedUrl(path, 6 * 3600);
  return data?.signedUrl ?? null;
}

export function description(p: PublicSynthesis) {
  const text = docToText(p.doc, "none").replace(/^#+ .*$/gm, "").replace(/\s+/g, " ").trim();
  return text.length > 200 ? `${text.slice(0, 197).replace(/\s+\S*$/, "")}…` : text;
}
