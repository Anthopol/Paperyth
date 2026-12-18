import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { HttpError } from "@/lib/errors";
import { consumeOrThrow } from "@/lib/entitlements";
import { getSetting } from "@/lib/settings";
import type { curateSchema } from "@/lib/validation/research";
import { nextAlias, type Collection } from "./collection";
import { updateStep } from "./jobs";

export const MIN_PAPERS = 3;
export const MAX_PAPERS = 30;

type Action = z.infer<typeof curateSchema>;
type CP = { alias: string; status: string; paper_id: string | null; document_id: string | null };

/**
 * Applies one curation action. `db` is the user's RLS-scoped client, so a user
 * can only ever touch their own collection and uploads.
 */
export async function applyCuration(db: SupabaseClient, col: Collection, userId: string, a: Action): Promise<Record<string, unknown>> {
  if (["writing", "ready"].includes(col.status) && a.action !== "confirm") {
    throw new HttpError(409, "locked", "The paper set is locked once writing starts");
  }
  const { data } = await db.from("collection_papers").select("alias, status, paper_id, document_id").eq("collection_id", col.id);
  const rows = (data ?? []) as CP[];
  const active = rows.filter((r) => r.status === "kept" || r.status === "proposed");
  const find = (alias: string) => {
    const r = rows.find((x) => x.alias === alias);
    if (!r) throw new HttpError(404, "not_found", `No paper ${alias} in this research`);
    return r;
  };

  switch (a.action) {
    case "keep":
    case "restore":
      find(a.alias);
      if (active.length >= MAX_PAPERS && find(a.alias).status === "removed") throw new HttpError(409, "too_many", `At most ${MAX_PAPERS} papers`);
      await db.from("collection_papers").update({ status: "kept" }).eq("collection_id", col.id).eq("alias", a.alias);
      return { alias: a.alias, status: "kept" };
    case "remove":
      find(a.alias);
      await db.from("collection_papers").update({ status: "removed" }).eq("collection_id", col.id).eq("alias", a.alias);
      return { alias: a.alias, status: "removed" };
    case "keep_all":
      await db.from("collection_papers").update({ status: "kept" }).eq("collection_id", col.id).eq("status", "proposed");
      return { ok: true };
    case "add": {
      const existing = rows.find((r) => r.paper_id === a.paperId);
      if (existing) {
        await db.from("collection_papers").update({ status: "kept" }).eq("collection_id", col.id).eq("alias", existing.alias);
        return { alias: existing.alias, status: "kept" };
      }
      if (active.length >= MAX_PAPERS) throw new HttpError(409, "too_many", `At most ${MAX_PAPERS} papers`);
      const { data: paper } = await db.from("papers").select("id, has_fulltext").eq("id", a.paperId).maybeSingle();
      if (!paper) throw new HttpError(404, "not_found", "Paper not found");
      const alias = nextAlias(rows.map((r) => r.alias));
      const { error } = await db.from("collection_papers").insert({
        collection_id: col.id,
        paper_id: a.paperId,
        alias,
        status: "kept",
        reason: "Added by you",
        is_abstract_only: !(paper as { has_fulltext: boolean }).has_fulltext,
      });
      if (error) throw error;
      return { alias, status: "kept" };
    }
    case "upload": {
      if (!(await getSetting("flag_uploads"))) throw new HttpError(403, "feature_disabled", "Uploads are switched off");
      if (active.length >= MAX_PAPERS) throw new HttpError(409, "too_many", `At most ${MAX_PAPERS} papers`);
      await consumeOrThrow(userId, "uploads_per_month");
      const { data: doc, error } = await db
        .from("user_documents")
        .insert({
          user_id: userId,
          title: a.title,
          authors: a.authors ?? null,
          year: a.year ?? null,
          text: a.text.slice(0, 200_000),
          embedding: a.embedding ? JSON.stringify(a.embedding) : null,
        })
        .select("id")
        .single();
      if (error || !doc) throw error ?? new Error("upload failed");
      const alias = nextAlias(rows.map((r) => r.alias));
      const { error: e2 } = await db.from("collection_papers").insert({
        collection_id: col.id,
        document_id: (doc as { id: string }).id,
        alias,
        status: "kept",
        reason: "Your uploaded document",
        is_abstract_only: false,
      });
      if (e2) throw e2;
      return { alias, status: "kept", documentId: (doc as { id: string }).id };
    }
    case "confirm": {
      if (col.status === "writing" || col.status === "ready") return { ok: true, already: true };
      if (active.length < MIN_PAPERS) throw new HttpError(409, "too_few", `Keep at least ${MIN_PAPERS} papers`);
      await db.from("collection_papers").update({ status: "kept" }).eq("collection_id", col.id).eq("status", "proposed");
      await db.from("collections").update({ status: "writing" }).eq("id", col.id);
      await updateStep(db, col.id, "curate", { status: "done", detail: `${active.length} papers kept` });
      await updateStep(db, col.id, "notes", { status: "pending", progress: { done: 0, total: active.length } });
      return { ok: true, kept: active.length };
    }
  }
}
