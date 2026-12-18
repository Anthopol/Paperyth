/** Speech-to-text adapter. Web Speech API in the browser; Groq Whisper on the server as fallback. */
export interface STTEngine {
  id: string;
  runsOn: "browser" | "server";
  transcribe(audio: Blob, opts?: { language?: string }): Promise<string>;
}
