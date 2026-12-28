"use client";

import { useEffect, useState } from "react";
import { Hourglass, RefreshCw } from "lucide-react";
import { hhmm } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import type { Pause } from "./usePipeline";

export function useCountdown(until: Date | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  if (!until) return null;
  const s = Math.max(0, Math.round((until.getTime() - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * The rate-limited state. "quota" means every free AI model the app shares is
 * busy or rate limited right now (not the user's own allowance): the pipeline
 * waits and resumes by itself. "limit" is the user's own plan limit.
 */
export function PauseBanner({ pause, upgrade, onRetry }: { pause: Pause; upgrade?: boolean; onRetry?: () => void }) {
  const left = useCountdown(pause.until);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-warn/40 bg-warn/10 px-3 py-2.5 text-sm">
      <Hourglass className="size-4 shrink-0 text-warn" />
      {pause.reason === "quota" ? (
        <span className="min-w-0 flex-1">
          <span className="font-medium">Free AI models busy</span> — resumes at <span className="font-mono">{pause.until ? hhmm(pause.until) : "soon"}</span>
          {left && <span className="meta ml-1.5">({left})</span>}.
          <span className="mt-0.5 block text-xs text-muted-foreground">
            The free models are shared and sometimes all say “slow down” at once. Paperyth waits and carries on by itself. This doesn’t use your own allowance, and nothing is lost: you can close this tab.
          </span>
        </span>
      ) : (
        <span className="min-w-0 flex-1">
          {pause.message}
          {pause.until && (
            <>
              {" "}— resets at <span className="font-mono">{hhmm(pause.until)}</span> on {pause.until.toLocaleDateString()}
            </>
          )}
          .
        </span>
      )}
      {pause.reason === "quota" && onRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RefreshCw /> Try now
        </Button>
      )}
      {upgrade && pause.reason === "limit" && (
        <a href="/pricing" className="ml-auto font-mono text-xs underline">
          Upgrade
        </a>
      )}
    </div>
  );
}
