"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const BARS = 5;
/** Which slice of the voice range each bar listens to (centre bars = speech band). */
const BANDS = [[2, 4], [4, 8], [8, 14], [14, 22], [22, 34]] as const;

/**
 * A small equalizer that moves with the user's voice, so they can see the mic
 * hears them. Reads levels from the live mic stream with a Web Audio
 * AnalyserNode and writes bar heights straight to the DOM (no re-renders).
 * Without a stream (e.g. Android) it shows a slow idle wave instead.
 */
export function VoiceMeter({ stream, className }: { stream: MediaStream | null; className?: string }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    if (!stream) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.7;
    const els = bars.current;
    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (reduce && t - last < 200) return; // calmer updates when motion is reduced
      last = t;
      analyser.getByteFrequencyData(data);
      BANDS.forEach(([a, b], i) => {
        let sum = 0;
        for (let k = a; k < b; k++) sum += data[k] ?? 0;
        const level = Math.min(1, sum / (b - a) / 160);
        const el = els[i];
        if (el) el.style.transform = `scaleY(${Math.max(0.15, level).toFixed(3)})`;
      });
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      source.disconnect();
      void ctx.close();
      els.forEach((el) => el && (el.style.transform = ""));
    };
  }, [stream]);

  return (
    <span className={cn("inline-flex h-5 items-center gap-[3px]", className)} role="img" aria-label="Listening: your voice level">
      {Array.from({ length: BARS }, (_, i) => (
        <span
          key={i}
          ref={(el) => {
            bars.current[i] = el;
          }}
          className={cn(
            "block h-full w-[3px] origin-center rounded-full bg-destructive transition-transform duration-75",
            !stream && "animate-[voice-idle_1.1s_ease-in-out_infinite] motion-reduce:animate-none",
          )}
          style={!stream ? { animationDelay: `${i * 120}ms`, transform: "scaleY(0.3)" } : { transform: "scaleY(0.15)" }}
        />
      ))}
    </span>
  );
}
