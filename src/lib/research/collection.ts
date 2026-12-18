import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "@/lib/errors";
import type { SearchPlan } from "@/lib/llm/prompts/plan";

export type Collection = {
  id: string;
  user_id: string;
  topic: string;
  thesis: string | null;
  year_from: number | null;
  year_to: number | null;
  level: "beginner" | "professional";
  length: "short" | "medium" | "long";
  plan: SearchPlan | null;
  status: "draft" | "discovering" | "curating" | "writing" | "ready" | "paused" | "error";
  tags: string[];
  created_at: string;
  updated_at: string;
};

/** Loads a collection through the user's RLS-scoped client: 404 if it isn't theirs. */
export async function loadCollection(db: SupabaseClient, id: string): Promise<Collection> {
  const { data } = await db.from("collections").select("*").eq("id", id).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "Research not found");
  return data as Collection;
}

export function aliasNumber(alias: string) {
  return Number(alias.replace(/^P/, "")) || 0;
}

export function nextAlias(existing: string[]) {
  return `P${existing.reduce((m, a) => Math.max(m, aliasNumber(a)), 0) + 1}`;
}
