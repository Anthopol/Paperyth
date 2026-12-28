"use client";

import { Check, CircleDashed, Hourglass, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { BusyLabel } from "@/components/busy-label";
import { PipelineProgress } from "./pipeline-progress";
import type { ResearchState } from "./types";
import { writingPercent } from "./progress";

/** Live writing screen: notes → outline → one section per call → validation. */
export function WritingProgress({
  state,
  activity,
  running,
  paused = false,
  onResume,
}: {
  state: ResearchState;
  activity: string | null;
  running: boolean;
  paused?: boolean;
  onResume: () => void;
}) {
  const steps = state.job?.steps ?? [];
  const sections = state.synthesis?.sections ?? [];
  const pct = writingPercent(steps, sections);

  return (
    <section className="grid gap-6 md:grid-cols-[1fr_260px]" aria-label="Writing progress">
      <div className="space-y-5">
        <div>
          <p className="kicker">writing</p>
          <h2 className="font-serif text-2xl">{state.synthesis?.title ?? "Drafting your synthesis"}</h2>
          <Progress value={pct} className="mt-3" aria-label="Overall progress" />
          <p className="meta mt-1.5">{pct}% · saved step by step — you can close this tab and come back</p>
        </div>

        {running && (
          <p className="font-mono text-sm text-cite" aria-live="polite">
            <BusyLabel key={activity ?? "working"} words={[activity ?? "Working…"]} dots={false} className="[&_svg]:size-3.5" />
          </p>
        )}
        {!running && paused && (
          <p className="meta flex items-center gap-2">
            <Hourglass className="size-3.5 text-warn" /> Waiting for a free AI model. It carries on by itself.
          </p>
        )}
        {!running && !paused && (
          <Button variant="outline" onClick={onResume}>
            <Play /> Resume writing
          </Button>
        )}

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
      </div>
      <aside className="h-fit rounded-lg border bg-card p-3">
        <PipelineProgress steps={steps} />
      </aside>
    </section>
  );
}
