"use client";

import { useRef } from "react";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** Audio player for a published synthesis (the owner's saved MP3), with chapters. */
export function PublicAudio({
  src,
  chapters,
  mode,
}: {
  src: string;
  chapters: { heading: string; start: number }[];
  mode: string;
}) {
  const ref = useRef<HTMLAudioElement>(null);
  return (
    <section aria-label="Listen" className="bg-muted/30 space-y-2 rounded-lg border p-3">
      <p className="kicker">listen · {mode === "podcast" ? "two-host podcast" : "narrated"}</p>
      <audio ref={ref} controls preload="metadata" src={src} className="w-full" />
      {chapters.length > 1 && (
        <details>
          <summary className="meta cursor-pointer">chapters</summary>
          <ol className="mt-1 space-y-0.5 text-sm">
            {chapters.map((c, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="w-full truncate text-left hover:underline"
                  onClick={() => {
                    if (!ref.current) return;
                    ref.current.currentTime = c.start;
                    void ref.current.play();
                  }}
                >
                  <span className="meta mr-2">{mmss(c.start)}</span>
                  {c.heading}
                </button>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
