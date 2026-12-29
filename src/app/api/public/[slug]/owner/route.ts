import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/auth/session";

type Ctx = { params: Promise<{ slug: string }> };

/**
 * "Is the signed-in person the author of this public page?" Answers only yes/no
 * (plus the research id, which is theirs). Signed out or not the owner: { mine: false }.
 * Row Level Security means the query can only ever find the caller's own synthesis.
 */
export async function GET(_req: Request, { params }: Ctx) {
  const { slug } = await params;
  const no = NextResponse.json(
    { mine: false },
    { headers: { "cache-control": "private, no-store" } },
  );
  if (!supabaseConfigured() || !/^[a-z0-9-]{3,80}$/.test(slug)) return no;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return no;
  const { data } = await supabase
    .from("syntheses")
    .select("collection_id")
    .eq("public_slug", slug)
    .eq("user_id", user.id)
    .maybeSingle();
  const row = data as { collection_id: string } | null;
  if (!row) return no;
  return NextResponse.json(
    { mine: true, collectionId: row.collection_id },
    { headers: { "cache-control": "private, no-store" } },
  );
}
