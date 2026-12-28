"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A spinner with a short word that changes every couple of seconds
 * ("Starting… → Reading your idea… → Opening the workspace…"), so a long
 * wait never looks frozen. It stops on the last word instead of looping.
 */
export function BusyLabel({ words, every = 1800, dots = true, className }: { words: string[]; every?: number; dots?: boolean; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (words.length < 2) return;
    const t = setInterval(() => setI((n) => Math.min(n + 1, words.length - 1)), every);
    return () => clearInterval(t);
  }, [words.length, every]);
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Loader2 className="animate-spin" aria-hidden />
      <span key={i} aria-live="polite" className="animate-in fade-in slide-in-from-bottom-1 duration-300">
        {words[i]}
        {dots && "…"}
      </span>
    </span>
  );
}
