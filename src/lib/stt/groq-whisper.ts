import "server-only";
import { env } from "@/lib/env";
import { GROQ_BASE_URL } from "@/lib/llm/providers/groq";
import type { STTEngine } from "./types";

export const MAX_STT_BYTES = 25 * 1024 * 1024;

export function groqWhisper(): STTEngine | null {
  const key = env.groqKey();
  if (!key) return null;
  return {
    id: "groq-whisper",
    runsOn: "server",
    async transcribe(audio, opts) {
      const form = new FormData();
      form.append("file", audio, "speech.webm");
      form.append("model", env.groqWhisperModel());
      form.append("response_format", "json");
      if (opts?.language) form.append("language", opts.language);
      const res = await fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}` },
        body: form,
      });
      if (!res.ok) {
        const err = new Error(`whisper HTTP ${res.status}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }
      const data = (await res.json()) as { text?: string };
      return (data.text ?? "").trim();
    },
  };
}
