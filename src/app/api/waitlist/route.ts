import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { json, parseBody, withErrors } from "@/lib/api";

export const POST = withErrors(async (req) => {
  const { email, note } = await parseBody(req, z.object({ email: z.string().email().max(254), note: z.string().max(500).optional() }));
  await createAdminClient().from("waitlist").upsert({ email: email.toLowerCase(), note: note ?? null }, { onConflict: "email", ignoreDuplicates: true });
  return json({ ok: true });
});
