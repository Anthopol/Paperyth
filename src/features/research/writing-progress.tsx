"use client";

import { Check, CircleDashed, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { PipelineProgress } from "./pipeline-progress";
import type { ResearchState } from "./types";

/** Live writing screen: notes → outline → one section per call → validation. */
export function WritingProgress({ state, activity, running, onResume }: { state: ResearchState; activity: string | null; running: boolean; onResume: () => void }) {
  const steps = state.job?.steps ?? [];
  const writing = steps.slice(4);
  const doneCount = writing.filter((s) => s.status === "done").length;
  const sections = state.synthesis?.sections ?? [];
  const secDone = sections.filter((s) => s.status === "done").length;
  const pct = Math.round(((doneCount + (sections.length ? secDone / sections.length : 0)) / writing.length) * 100);

  return (
    <section className="grid gap-6 md:grid-cols-[1fr_260px]" aria-label="Writing progress">
      <div className="space-y-5">
        <div>
          <p className="kicker">writing</p>
          <h2 className="font-serif text-2xl">{state.synthesis?.title ?? "Drafting your synthesis"}</h2>
          <Progress value={pct} className="mt-3" aria-label="Overall progress" />
          <p className="meta mt-1.5">{pct}% · saved step by step — you can close this tab and come back</p>
        </div>
        {sections.length > 0 && (
          <ol className="divide-y rounded-lg border bg-card">
            {sections.map((s) => (
              <li key={s.index} className="flex items-start gap-3 px-3 py-2.5">
                <span className="mt-1">{s.status === "done" ? <Check className="size-4 text-ok" /> : <CircleDashed className="size-4 text-muted-foreground" />}</span>
                <div className="min-w-0">
                  <p className="font-serif">
                    <span className="meta mr-2">§{s.index + 1}</span>
                    {s.heading}
                  </p>
                  {s.summary && <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{s.summary}</p>}
                </div>
              </li>
            ))}
          </ol>
        )}
        {!running && (
          <Button variant="outline" onClick={onResume}>
            <Play /> Resume writing
          </Button>
        )}
        {running && (
          <p className="meta flex items-center gap-2">
            <Loader2 className="size-3 animate-spin" /> working…
          </p>
        )}
      </div>
      <aside className="h-fit rounded-lg border bg-card p-3">
        <PipelineProgress steps={steps} activity={activity} />
      </aside>
    </section>
  );
}
