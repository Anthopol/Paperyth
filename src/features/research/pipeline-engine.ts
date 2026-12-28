import { api, ApiError } from "@/lib/browser/api";
import { embedTexts } from "@/lib/browser/embeddings";
import type { ResearchState, Step } from "./types";

export type Pause = { until: Date | null; reason: "quota" | "limit"; message: string };

export type EngineView = {
  state: ResearchState | null;
  loadError: string | null;
  activity: string | null;
  pause: Pause | null;
  error: string | null;
  running: boolean;
};

const STEP_ORDER = ["plan", "search", "rank", "curate", "notes", "outline", "sections", "finalize"] as const;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Candidate = { id: string; title: string; abstract: string };

function stepOf(s: ResearchState | null, name: string): Step | undefined {
  return s?.job?.steps.find((x) => x.name === name);
}

/**
 * Client orchestrator (framework-free). Reads the job's steps from the DB,
 * runs the next one through its short API route, retries with backoff, pauses
 * when the free AI quota is used up and resumes by itself, and picks up where
 * it left off after a reload.
 */
export class PipelineEngine {
  view: EngineView = { state: null, loadError: null, activity: null, pause: null, error: null, running: false };
  private busy = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(
    private id: string,
    private onChange: (v: EngineView) => void,
  ) {}

  private set(patch: Partial<EngineView>) {
    if (this.stopped) return;
    this.view = { ...this.view, ...patch };
    this.onChange(this.view);
  }

  dispose() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  async refresh(): Promise<ResearchState | null> {
    try {
      const s = await api<ResearchState>(`/api/research/${this.id}`);
      this.set({ state: s, loadError: null });
      return s;
    } catch (e) {
      this.set({ loadError: e instanceof ApiError ? e.message : "Couldn't load this research" });
      return null;
    }
  }

  /** First load: resume a paused job when its time comes, otherwise run. */
  async start() {
    this.stopped = false; // re-armed after a dev-mode effect re-run
    const s = await this.refresh();
    if (!s?.job) return;
    if (s.job.status === "paused" && s.job.paused_until && new Date(s.job.paused_until) > new Date()) {
      this.scheduleResume(new Date(s.job.paused_until), "quota", "The free AI models are busy");
      return;
    }
    await this.drive();
  }

  private scheduleResume(until: Date | null, reason: Pause["reason"], message: string) {
    this.set({ pause: { until, reason, message } });
    if (reason !== "quota" || !until) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.set({ pause: null });
      void this.drive();
    }, Math.max(2_000, until.getTime() - Date.now() + 2_000));
  }

  /** Skips the wait after a busy pause and tries again now. */
  retryNow() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.set({ pause: null });
    return this.drive();
  }

  /** Calls a step route with retries; returns null when paused or limited. */
  private async callStep<T>(url: string, body: unknown = {}): Promise<T | null> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await api<T>(url, { body });
      } catch (e) {
        if (e instanceof ApiError && e.code === "quota_exhausted") {
          this.scheduleResume(e.retryAfter, "quota", "The free AI models are busy");
          return null;
        }
        if (e instanceof ApiError && e.code === "limit_reached") {
          this.scheduleResume(e.retryAfter, "limit", e.message);
          return null;
        }
        const retryable = !(e instanceof ApiError) || e.status >= 500;
        if (retryable && attempt < 2) {
          await sleep(attempt === 0 ? 3_000 : 10_000);
          continue;
        }
        throw e;
      }
    }
  }

  private async embedAndRank(candidates: Candidate[], s: ResearchState) {
    let body: { intentEmbedding?: number[]; embeddings?: Record<string, number[]> } = {};
    if (candidates.length) {
      this.set({ activity: `Reading ${candidates.length} candidates on your device…` });
      try {
        const intent = [s.collection.topic, s.collection.thesis ?? "", ...(s.collection.plan?.concepts ?? [])].join(". ");
        const vecs = await embedTexts([intent, ...candidates.map((c) => `${c.title}. ${c.abstract}`)], {
          onModelProgress: (p) => this.set({ activity: `Getting the paper-ranking model ready (first time only) · ${Math.round(p)}%…` }),
        });
        body = { intentEmbedding: vecs[0], embeddings: Object.fromEntries(candidates.map((c, i) => [c.id, vecs[i + 1]])) };
      } catch {
        this.set({ activity: "On-device model unavailable — ranking by keywords instead…" });
      }
    }
    this.set({ activity: "Ranking and choosing papers…" });
    return this.callStep(`/api/research/${this.id}/rank`, body);
  }

  private async exclusive(fn: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.set({ running: true, error: null });
    try {
      await fn();
    } catch (e) {
      this.set({ error: e instanceof Error ? e.message : "Something went wrong" });
      await this.refresh();
    } finally {
      this.busy = false;
      this.set({ running: false, activity: null });
    }
  }

  /** Runs automatic steps until the pipeline needs the researcher or is done. */
  drive() {
    return this.exclusive(async () => {
      for (let guard = 0; guard < 200 && !this.stopped; guard++) {
        const s = this.view.state ?? (await this.refresh());
        if (!s?.job) return;
        const next = STEP_ORDER.find((n) => stepOf(s, n)?.status !== "done");
        if (!next) return;
        switch (next) {
          case "plan":
            this.set({ activity: "Turning your idea into a search plan…" });
            if (!(await this.callStep(`/api/research/${this.id}/plan`))) return;
            await this.refresh();
            return; // plan chips show; search starts on confirm or after the countdown
          case "search":
          case "curate":
            return; // waits for the researcher
          case "rank": {
            const { candidates } = await api<{ candidates: Candidate[] }>(`/api/research/${this.id}/search`);
            if (!(await this.embedAndRank(candidates, s))) return;
            break;
          }
          case "notes": {
            const pr = stepOf(s, "notes")?.progress;
            this.set({ activity: `Reading papers and taking notes${pr ? ` · ${pr.done}/${pr.total} read` : ""}…` });
            if (!(await this.callStep(`/api/research/${this.id}/notes`))) return;
            break;
          }
          case "outline":
            this.set({ activity: "Planning the synthesis…" });
            if (!(await this.callStep(`/api/research/${this.id}/outline`))) return;
            break;
          case "sections": {
            const pr = stepOf(s, "sections")?.progress;
            this.set({ activity: `Writing section ${(pr?.done ?? 0) + 1}${pr ? ` of ${pr.total}` : ""}…` });
            if (!(await this.callStep(`/api/research/${this.id}/section`))) return;
            break;
          }
          case "finalize":
            this.set({ activity: "Checking every citation and assembling the paper…" });
            if (!(await this.callStep(`/api/research/${this.id}/finalize`))) return;
            break;
        }
        await this.refresh();
      }
    });
  }

  /** Search + rank, after the plan is confirmed or its countdown ends. */
  continueDiscovery() {
    return this.exclusive(async () => {
      this.set({ activity: "Searching OpenAlex and CORE…" });
      const r = await this.callStep<{ candidates: Candidate[] }>(`/api/research/${this.id}/search`);
      if (!r) return;
      const s = (await this.refresh())!;
      if (!(await this.embedAndRank(r.candidates, s))) return;
      await this.refresh();
    });
  }
}
