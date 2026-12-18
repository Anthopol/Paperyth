import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { ensureProfile, INVITE_COOKIE } from "@/lib/auth/onboard";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/research/new";
}

/** OAuth (Google) and magic-link landing: exchange the code, then onboard. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const supabase = await createClient();

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  let error: string | null = url.searchParams.get("error_description");

  if (!error && code) {
    const r = await supabase.auth.exchangeCodeForSession(code);
    error = r.error?.message ?? null;
  } else if (!error && tokenHash && type) {
    const r = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    error = r.error?.message ?? null;
  } else if (!error) {
    error = "Missing sign-in code";
  }

  const back = (q: string) => NextResponse.redirect(new URL(`/sign-in?${q}`, url.origin));
  if (error) return back(`error=${encodeURIComponent(error)}`);

  const { data } = await supabase.auth.getUser();
  if (!data.user) return back("error=session");
  const meta = data.user.user_metadata as { full_name?: string; name?: string } | undefined;
  const result = await ensureProfile(
    { id: data.user.id, email: data.user.email ?? null, name: meta?.full_name ?? meta?.name },
    request.cookies.get(INVITE_COOKIE)?.value,
  );
  if (!result.ok) {
    await supabase.auth.signOut();
    return back(`error=${result.reason}`);
  }
  const res = NextResponse.redirect(new URL(next, url.origin));
  res.cookies.delete(INVITE_COOKIE);
  return res;
}
