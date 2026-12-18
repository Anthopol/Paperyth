import { Check, CircleDashed, Hourglass, Loader2, TriangleAlert, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Step } from "./types";

const LABELS: Record<string, string> = {
  plan: "Search plan",
  search: "Search OpenAlex + CORE",
  rank: "Rank & choose",
  curate: "Your curation",
  notes: "Paper notes",
  outline: "Outline",
  sections: "Write sections",
  finalize: "Validate citations",
};

function Icon({ status }: { status: Step["status"] }) {
  switch (status) {
    case "done":
      return <Check className="size-3.5 text-ok" />;
    case "running":
      return <Loader2 className="size-3.5 animate-spin text-cite" />;
    case "paused":
      return <Hourglass className="size-3.5 text-warn" />;
    case "error":
      return <TriangleAlert className="size-3.5 text-destructive" />;
    case "waiting":
      return <UserRound className="size-3.5 text-cite" />;
    default:
      return <CircleDashed className="size-3.5 text-muted-foreground/60" />;
  }
}

export function PipelineProgress({ steps, activity, compact }: { steps: Step[]; activity?: string | null; compact?: boolean }) {
  return (
    <div className="space-y-2">
      <ol className={cn("grid gap-1", compact ? "grid-cols-4 md:grid-cols-8" : "")} aria-label="Pipeline progress">
        {steps.map((s, i) => (
          <li key={s.name} className={cn("flex items-start gap-2 font-mono text-xs", s.status === "pending" && "text-muted-foreground")} title={s.detail}>
            <span className="mt-0.5">
              <Icon status={s.status} />
            </span>
            <span className={cn(compact && "hidden md:inline")}>
              <span className="text-muted-foreground">{String(i + 1).padStart(2, "0")} </span>
              {LABELS[s.name]}
              {!compact && s.progress && s.progress.total > 0 && (
                <span className="text-muted-foreground">
                  {" "}
                  · {s.progress.done}/{s.progress.total}
                </span>
              )}
              {!compact && s.detail && s.status !== "pending" && <span className="block text-[11px] text-muted-foreground">{s.detail}</span>}
            </span>
          </li>
        ))}
      </ol>
      {activity && (
        <p className="flex items-center gap-2 font-mono text-xs text-cite" aria-live="polite">
          <Loader2 className="size-3 animate-spin" /> {activity}
        </p>
      )}
    </div>
  );
}
