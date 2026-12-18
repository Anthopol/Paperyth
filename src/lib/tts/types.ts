export type AudioChunk = { samples: Float32Array; sampleRate: number; text: string };

/** Text-to-speech adapter. Kokoro runs in the browser now; a hosted (paid) engine can be added later. */
export interface TTSEngine {
  id: string;
  runsOn: "browser" | "server";
  voices(): { id: string; label: string }[];
  synthesize(text: string, voice: string, opts?: { speed?: number }): AsyncIterable<AudioChunk>;
}
