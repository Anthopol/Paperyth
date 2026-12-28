import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError, QuotaExhaustedError } from "@/lib/errors";
import { updateStep, type StepName } from "./jobs";

/**
 * Runs one pipeline step: marks it running, then done (or paused on the shared
 * AI quota, or error), so the browser can resume from the DB state.
 */
export async function runStep<T>(
  db: SupabaseClient,
  collectionId: string,
  step: StepName,
  fn: () => Promise<{ result: T; detail?: string; data?: Record<string, unknown>; progress?: { done: number; total: number }; done?: boolean }>,
): Promise<T> {
  await updateStep(db, collectionId, step, { status: "running" });
  try {
    const r = await fn();
    await updateStep(db, collectionId, step, {
      status: r.done === false ? "running" : "done",
      detail: r.detail,
      data: r.data,
      progress: r.progress,
    });
    return r.result;
  } catch (e) {
    if (e instanceof QuotaExhaustedError) {
      await updateStep(db, collectionId, step, { status: "paused", detail: "AI models busy — retrying automatically" }, { paused_until: e.retryAfter.toISOString() });
      await db.from("collections").update({ status: "paused" }).eq("id", collectionId);
    } else if (e instanceof HttpError && e.status < 500 && e.code !== "ai_failed") {
      await updateStep(db, collectionId, step, { status: "pending", detail: e.message });
    } else {
      await updateStep(db, collectionId, step, { status: "error", detail: e instanceof Error ? e.message.slice(0, 300) : "error" });
    }
    throw e;
  }
}
