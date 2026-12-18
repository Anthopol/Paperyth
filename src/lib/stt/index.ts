import "server-only";
import type { STTEngine } from "./types";
import { groqWhisper } from "./groq-whisper";

/** Vercel Hobby caps request bodies at 4.5 MB, below Groq's 25 MB: about 15 minutes of Opus audio. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

let override: STTEngine | null | undefined;

/** The server speech-to-text engine (Groq Whisper now; a paid engine is one more adapter). */
export function serverSTT(): STTEngine | null {
  return override !== undefined ? override : groqWhisper();
}

/** Tests only. */
export function setServerSTT(e: STTEngine | null | undefined) {
  override = e;
}
