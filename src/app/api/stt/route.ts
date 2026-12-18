import { json, withUser } from "@/lib/api";
import { consumeOrThrow } from "@/lib/entitlements";
import { HttpError, QuotaExhaustedError } from "@/lib/errors";
import { MAX_UPLOAD_BYTES, serverSTT } from "@/lib/stt";
import { logUsage } from "@/lib/llm/usage";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const LANG = /^[a-z]{2}$/;

/** Speech to text fallback (browsers without the Web Speech API). Multipart: audio (file), language (optional). */
export const POST = withUser(async ({ req, user }) => {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64 * 1024) throw new HttpError(413, "too_large", "Recording is too long (4 MB max). Try a shorter clip.");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    throw new HttpError(400, "invalid_body", "Send the audio as multipart form data");
  }
  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) throw new HttpError(400, "invalid_body", "No audio received");
  if (audio.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "too_large", "Recording is too long (4 MB max). Try a shorter clip.");
  if (audio.type && !audio.type.startsWith("audio/") && !audio.type.startsWith("video/webm")) throw new HttpError(415, "unsupported_type", "That isn't an audio file");
  const language = form.get("language");
  if (language !== null && (typeof language !== "string" || !LANG.test(language))) throw new HttpError(400, "invalid_body", "language must be a 2-letter code");

  const engine = serverSTT();
  if (!engine) throw new HttpError(503, "stt_unavailable", "Server transcription isn't set up (GROQ_API_KEY missing)");

  await consumeOrThrow(user.id, "ai_requests_per_day");
  try {
    const text = await engine.transcribe(audio, { language: language ?? undefined });
    void logUsage(createAdminClient(), { userId: user.id, provider: engine.id, model: "whisper", task: "stt", tokensIn: 0, tokensOut: 0, estCostUsd: 0, ok: true });
    return json({ text });
  } catch (e) {
    const status = (e as { status?: number }).status;
    void logUsage(createAdminClient(), { userId: user.id, provider: engine.id, model: "whisper", task: "stt", tokensIn: 0, tokensOut: 0, estCostUsd: 0, ok: false, error: (e as Error).message });
    if (status === 429) throw new QuotaExhaustedError(new Date(Date.now() + 60_000));
    throw new HttpError(502, "stt_failed", "Transcription failed. Try again.");
  }
});
