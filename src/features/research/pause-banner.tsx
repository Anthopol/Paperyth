"use client";

import { useEffect, useState } from "react";
import { Hourglass } from "lucide-react";
import { hhmm } from "@/lib/browser/api";
import type { Pause } from "./usePipeline";

function useCountdown(until: Date | null) {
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

/** The rate-limited state: "free AI quota used up — resumes at HH:MM", with a live countdown. */
export function PauseBanner({ pause, upgrade }: { pause: Pause; upgrade?: boolean }) {
  const left = useCountdown(pause.until);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-md border border-warn/40 bg-warn/10 px-3 py-2.5 text-sm">
      <Hourglass className="size-4 text-warn" />
      {pause.reason === "quota" ? (
        <span>
          Free AI quota used up — resumes at <span className="font-mono">{pause.until ? hhmm(pause.until) : "later"}</span>
          {left && <span className="meta ml-2">({left})</span>}. Nothing is lost; you can close this tab.
        </span>
      ) : (
        <span>
          {pause.message}
          {pause.until && (
            <>
              {" "}— resets at <span className="font-mono">{hhmm(pause.until)}</span> on {pause.until.toLocaleDateString()}
            </>
          )}
          .
        </span>
      )}
      {upgrade && pause.reason === "limit" && (
        <a href="/pricing" className="ml-auto font-mono text-xs underline">
          Upgrade
        </a>
      )}
    </div>
  );
}
