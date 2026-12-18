import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const err = request.nextUrl.searchParams.get("error");
  return NextResponse.redirect(new URL(err ? `/sign-in?error=${encodeURIComponent(err)}` : "/sign-in", request.nextUrl.origin), { status: 303 });
}

export const GET = signOut;
export const POST = signOut;
