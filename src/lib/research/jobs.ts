import type { SupabaseClient } from "@supabase/supabase-js";

/** Pipeline steps, in order. The browser runs them one short call at a time. */
export const STEPS = ["plan", "search", "rank", "curate", "notes", "outline", "sections", "finalize"] as const;
export type StepName = (typeof STEPS)[number];
export type StepStatus = "pending" | "running" | "done" | "paused" | "error" | "waiting";

export type Step = {
  name: StepName;
  status: StepStatus;
  detail?: string;
  progress?: { done: number; total: number };
  data?: Record<string, unknown>;
  updatedAt?: string;
};

export function initialSteps(): Step[] {
  return STEPS.map((name) => ({ name, status: "pending" }));
}

export function setStep(steps: Step[], name: StepName, patch: Partial<Step>): Step[] {
  const out = STEPS.map((n) => steps.find((s) => s.name === n) ?? { name: n, status: "pending" as StepStatus });
  return out.map((s) => (s.name === name ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s));
}

/** Resets a step and everything after it to pending (used when re-running discovery). */
export function resetFrom(steps: Step[], name: StepName): Step[] {
  const idx = STEPS.indexOf(name);
  return setStep(steps, name, {}).map((s) => (STEPS.indexOf(s.name) >= idx ? { name: s.name, status: "pending" } : s));
}

export function nextStep(steps: Step[]): Step | null {
  for (const n of STEPS) {
    const s = steps.find((x) => x.name === n);
    if (!s || s.status !== "done") return s ?? { name: n, status: "pending" };
  }
  return null;
}

type JobRow = { id: string; steps: Step[]; status: string; paused_until: string | null };

export async function getJob(db: SupabaseClient, collectionId: string): Promise<JobRow | null> {
  const { data } = await db.from("jobs").select("id, steps, status, paused_until").eq("collection_id", collectionId).maybeSingle();
  return (data as JobRow | null) ?? null;
}

/** Updates one step of a collection's job. */
export async function updateStep(db: SupabaseClient, collectionId: string, name: StepName, patch: Partial<Step>, jobPatch: Record<string, unknown> = {}) {
  const job = await getJob(db, collectionId);
  if (!job) return;
  const steps = setStep(job.steps ?? [], name, patch);
  const anyRunning = steps.some((s) => s.status === "running");
  await db
    .from("jobs")
    .update({
      steps,
      current_step: name,
      status: patch.status === "error" ? "error" : patch.status === "paused" ? "paused" : steps.every((s) => s.status === "done") ? "done" : anyRunning ? "running" : "pending",
      paused_until: patch.status === "paused" ? (jobPatch.paused_until ?? null) : null,
      error: patch.status === "error" ? (patch.detail ?? "error") : null,
      ...jobPatch,
    })
    .eq("collection_id", collectionId);
}

export function stepData<T>(steps: Step[] | null | undefined, name: StepName): T | undefined {
  return steps?.find((s) => s.name === name)?.data as T | undefined;
}
