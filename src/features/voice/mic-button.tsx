"use client";

import { Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useSpeechInput } from "./useSpeechInput";

/** A mic button that appends the transcript via onText. */
export function MicButton({ onText, label = "Dictate", onAudio }: { onText: (t: string) => void; label?: string; onAudio?: (b: Blob) => void }) {
  const { listening, start, stop, interim, supported } = useSpeechInput({
    onFinal: onText,
    onAudio,
    onError: (m) => toast.error(m),
  });
  if (!supported) return null;
  return (
    <div className="flex items-center gap-2">
      {listening && interim && <span className="meta max-w-48 truncate italic">{interim}</span>}
      <Button
        type="button"
        size="icon-sm"
        variant={listening ? "destructive" : "ghost"}
        aria-label={listening ? "Stop recording" : label}
        aria-pressed={listening}
        onClick={() => (listening ? stop() : start())}
      >
        {listening ? <Square className="animate-pulse" /> : <Mic />}
      </Button>
    </div>
  );
}
