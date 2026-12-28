import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { ensureDocumentNote, ensurePaperNote, writeCiteLinks } from "@/lib/research/notes";
import { updateStep } from "@/lib/research/jobs";
import { runStep } from "@/lib/research/step";
import { createAdminClient } from "@/lib/supabase/admin";
import { HttpError } from "@/lib/errors";

export const maxDuration = 60;
/** Papers read at the same time per call (each is one AI request; all run in parallel). */
const PER_CALL = 3;

type Row = { alias: string; paper_id: string | null; document_id: string | null };

/** Batch runner: writes notes for up to 3 kept papers per call, in parallel (cached notes are skipped). */
export const POST = withUser<{ id: string }>(async ({ supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  if (col.status !== "writing" && col.status !== "paused") throw new HttpError(409, "not_writing", "Confirm the paper set first");

  const result = await runStep(supabase, id, "notes", async () => {
    const { data } = await supabase.from("collection_papers").select("alias, paper_id, document_id").eq("collection_id", id).eq("status", "kept");
    const rows = (data ?? []) as Row[];
    const paperIds = rows.map((r) => r.paper_id).filter((x): x is string => Boolean(x));
    const docIds = rows.map((r) => r.document_id).filter((x): x is string => Boolean(x));
    const admin = createAdminClient();
    const [pn, dn] = await Promise.all([
      paperIds.length ? admin.from("paper_notes").select("paper_id").in("paper_id", paperIds) : Promise.resolve({ data: [] }),
      docIds.length ? supabase.from("document_notes").select("document_id").in("document_id", docIds) : Promise.resolve({ data: [] }),
    ]);
    const havePaper = new Set(((pn.data ?? []) as { paper_id: string }[]).map((r) => r.paper_id));
    const haveDoc = new Set(((dn.data ?? []) as { document_id: string }[]).map((r) => r.document_id));
    const todo = rows.filter((r) => (r.paper_id ? !havePaper.has(r.paper_id) : !haveDoc.has(r.document_id!)));

    // The papers of one call are read at the same time (each note is saved as soon as it's written).
    const batch = todo.slice(0, PER_CALL);
    const settled = await Promise.allSettled(
      batch.map((r) => (r.paper_id ? ensurePaperNote(r.paper_id, user.id) : ensureDocumentNote(supabase, r.document_id!, user.id))),
    );
    const failed = settled.find((x): x is PromiseRejectedResult => x.status === "rejected");
    if (failed) throw failed.reason; // notes already written are kept; the step pauses or retries
    // Open-access PDFs were just read: show which papers really had their full text.
    const batchPapers = batch.map((r) => r.paper_id).filter((x): x is string => Boolean(x));
    if (batchPapers.length) {
      const { data: ft } = await admin.from("papers").select("id, has_fulltext").in("id", batchPapers);
      await Promise.all(
        ((ft ?? []) as { id: string; has_fulltext: boolean }[]).map((p) =>
          supabase.from("collection_papers").update({ is_abstract_only: !p.has_fulltext }).eq("collection_id", id).eq("paper_id", p.id),
        ),
      );
    }
    const processed = batch.length;
    const remaining = todo.length - processed;
    const total = rows.length;
    const done = total - remaining;
    if (remaining === 0) {
      await writeCiteLinks(paperIds);
      await supabase.from("collections").update({ status: "writing" }).eq("id", id);
    }
    return { result: { done, total, remaining }, progress: { done, total }, done: remaining === 0, detail: `${done}/${total} papers read` };
  });
  if (result.remaining === 0) await updateStep(supabase, id, "notes", { status: "done", progress: { done: result.total, total: result.total } });
  return json(result);
});
