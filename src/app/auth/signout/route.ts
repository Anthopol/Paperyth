import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

async function signOut(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const err = request.nextUrl.searchParams.get("error");
  const res = NextResponse.redirect(new URL(err ? `/sign-in?error=${encodeURIComponent(err)}` : "/sign-in", request.nextUrl.origin), { status: 303 });
  // Wipes the offline copies of private pages, data and audio on this device.
  res.headers.set("Clear-Site-Data", '"cache"');
  return res;
}

export const GET = signOut;
export const POST = signOut;
