import { z } from "zod";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { ensureProfile, INVITE_COOKIE } from "@/lib/auth/onboard";
import { errorResponse, json, parseBody } from "@/lib/api";
import { HttpError } from "@/lib/errors";

/** Called by the browser after a passkey sign-in (no redirect through /auth/callback). */
export async function POST(req: Request) {
  try {
    const body = await parseBody(req, z.object({ inviteCode: z.string().max(64).optional() }));
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw new HttpError(401, "unauthorized");
    const jar = await cookies();
    const meta = data.user.user_metadata as { full_name?: string } | undefined;
    const r = await ensureProfile(
      { id: data.user.id, email: data.user.email ?? null, name: meta?.full_name },
      body.inviteCode ?? jar.get(INVITE_COOKIE)?.value,
    );
    if (!r.ok) {
      await supabase.auth.signOut();
      throw new HttpError(403, r.reason);
    }
    return json({ ok: true, role: r.role });
  } catch (e) {
    return errorResponse(e);
  }
}
