"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePipeline } from "./usePipeline";
import { PipelineProgress } from "./pipeline-progress";
import { PauseBanner } from "./pause-banner";
import { PlanEditor } from "./plan-editor";
import { CurateBoard } from "./curate-board";
import { WritingProgress } from "./writing-progress";
import { SynthesisWorkspace } from "@/features/synthesis/synthesis-workspace";

import { confirmDialog } from "@/components/confirm-dialog";
function done(steps: { name: string; status: string }[] | undefined, name: string) {
  return steps?.find((s) => s.name === name)?.status === "done";
}

export function ResearchWorkspace({ id }: { id: string }) {
  const router = useRouter();
  const p = usePipeline(id);
  const [startingWrite, setStartingWrite] = useState(false);
  const { state } = p;

  if (p.loadError) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <TriangleAlert className="mx-auto size-6 text-destructive" />
        <p className="mt-3 font-serif text-xl">{p.loadError}</p>
        <Link href="/library" className="meta mt-4 inline-block underline">
          Back to your library
        </Link>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-8 md:px-8">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-3/4" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  const steps = state.job?.steps ?? [];
  const c = state.collection;
  const ready = done(steps, "finalize") && state.synthesis;

  if (ready) {
    return <SynthesisWorkspace collectionId={id} />;
  }

  const discovering = !done(steps, "rank");
  const curating = !discovering && !done(steps, "curate");
  const planReady = Boolean(c.plan) && done(steps, "plan") && !done(steps, "search");

  async function confirmAndWrite() {
    setStartingWrite(true);
    try {
      await api(`/api/research/${id}/papers`, { body: { action: "confirm" } });
      await p.refresh(); // the writing screen takes over from here
      void p.drive();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setStartingWrite(false);
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: "Delete this research?", body: "Its papers, synthesis, notes, quizzes and audio are deleted too. This can't be undone.", destructive: true }))) return;
    await api(`/api/research/${id}`, { method: "DELETE" });
    router.push("/library");
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8 md:py-8">
      <header className="space-y-2 border-b pb-4">
        <div className="flex items-center justify-between gap-2">
          <p className="kicker">
            research · {c.level} · {c.length}
            {(c.year_from || c.year_to) && ` · ${c.year_from ?? "…"}–${c.year_to ?? "…"}`}
          </p>
          <Button variant="ghost" size="icon-sm" aria-label="Delete research" onClick={remove}>
            <Trash2 />
          </Button>
        </div>
        <h1 className="font-serif text-2xl leading-snug md:text-3xl">{c.topic}</h1>
        {c.thesis && <p className="font-serif text-muted-foreground italic">Thesis: {c.thesis}</p>}
      </header>

      {p.pause && <PauseBanner pause={p.pause} onRetry={p.retryNow} />}
      {p.error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm">
          <TriangleAlert className="size-4 text-destructive" />
          <span className="flex-1">{p.error}</span>
          <Button size="sm" variant="outline" onClick={() => (planReady ? p.continueDiscovery() : p.drive())}>
            <RefreshCw /> Retry
          </Button>
        </div>
      )}

      {discovering && (
        <div className="grid gap-6 md:grid-cols-[1fr_240px]">
          <div className="space-y-4">
            {planReady && c.plan ? (
              <PlanEditor id={id} plan={c.plan} onContinue={p.continueDiscovery} disabled={p.running || Boolean(p.pause)} />
            ) : (
              <div className="rounded-lg border border-dashed p-8 text-center">
                <p className="font-serif text-lg">{p.activity ?? (p.running ? "Working…" : "Preparing…")}</p>
                <p className="meta mt-2">Real papers from OpenAlex and CORE. This takes about a minute.</p>
              </div>
            )}
          </div>
          <aside className="rounded-lg border bg-card p-3">
            <PipelineProgress steps={steps.slice(0, 4)} activity={p.activity} />
          </aside>
        </div>
      )}

      {curating && <CurateBoard state={state} onChanged={p.refresh} onWrite={confirmAndWrite} writing={startingWrite} />}

      {!discovering && !curating && <WritingProgress state={state} activity={p.activity} running={p.running} paused={Boolean(p.pause)} onResume={p.drive} />}
    </div>
  );
}
