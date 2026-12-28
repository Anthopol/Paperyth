"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* Minimal Web Speech API typings (not in lib.dom for every TS version). */
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function canRecord() {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
}

export const STT_MAX_BYTES = 4 * 1024 * 1024; // Vercel request body cap (see src/lib/stt/index.ts)

/** Sends recorded audio to the Whisper fallback route. */
export async function transcribeBlob(blob: Blob): Promise<string> {
  if (blob.size > STT_MAX_BYTES) throw new Error("Recording is too long (4 MB max)");
  const form = new FormData();
  form.append("audio", blob, "speech.webm");
  const res = await fetch("/api/stt", { method: "POST", body: form });
  const body = (await res.json().catch(() => ({}))) as { text?: string; message?: string; error?: string };
  if (!res.ok) throw new Error(body.error === "quota_exhausted" ? "The free AI models are busy — try again in a minute" : (body.message ?? "Transcription failed"));
  return body.text ?? "";
}

/**
 * Speech input: Web Speech API where available (Chrome, Edge, Safari), else
 * MediaRecorder + /api/stt (Groq Whisper). If `onAudio` is given, the audio is
 * also recorded so voice notes can keep the original clip.
 */
export function useSpeechInput(opts: {
  onFinal: (text: string) => void;
  onAudio?: (blob: Blob) => void;
  onError?: (message: string) => void;
  preferServer?: boolean;
  lang?: string;
}) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  const [supported, setSupported] = useState(false);
  /** The live mic stream, for the level meter (null when none is open). */
  const [stream, setStream] = useState<MediaStream | null>(null);
  const meterStream = useRef<MediaStream | null>(null);
  const rec = useRef<Recognition | null>(null);
  const media = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const useServer = useRef(false);
  const optsRef = useRef(opts);
  useEffect(() => {
    optsRef.current = opts;
  });

  useEffect(() => {
    // Feature detection must run on the client after hydration.
    const ok = Boolean(recognitionCtor()) || canRecord();
    queueMicrotask(() => setSupported(ok));
  }, []);

  const startRecorder = useCallback(async (transcribe: boolean) => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    setStream(stream);
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunks.current = [];
    mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setStream((cur) => (cur === stream ? null : cur));
      const blob = new Blob(chunks.current, { type: mr.mimeType || "audio/webm" });
      optsRef.current.onAudio?.(blob);
      if (transcribe && blob.size > 0) {
        setTranscribing(true);
        try {
          const text = await transcribeBlob(blob);
          if (text) optsRef.current.onFinal(text);
        } catch (e) {
          optsRef.current.onError?.((e as Error).message);
        } finally {
          setTranscribing(false);
        }
      }
    };
    mr.start();
    media.current = mr;
  }, []);

  /**
   * A mic stream only for the level meter while the Web Speech API listens.
   * Skipped on Android, where a second capture can stop speech recognition;
   * the meter then shows a gentle idle animation instead.
   */
  const openMeter = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || /Android/i.test(navigator.userAgent)) return;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      meterStream.current = s;
      setStream(s);
    } catch {
      /* the meter is optional */
    }
  }, []);

  const closeMeter = useCallback(() => {
    const s = meterStream.current;
    meterStream.current = null;
    if (!s) return;
    s.getTracks().forEach((t) => t.stop());
    setStream((cur) => (cur === s ? null : cur));
  }, []);

  const start = useCallback(async () => {
    const Ctor = recognitionCtor();
    useServer.current = Boolean(optsRef.current.preferServer) || !Ctor;
    try {
      if (useServer.current) {
        if (!canRecord()) throw new Error("Recording isn't supported in this browser");
        await startRecorder(true);
      } else {
        const r = new Ctor!();
        r.lang = optsRef.current.lang ?? "en-US";
        r.continuous = true;
        r.interimResults = true;
        r.onresult = (e) => {
          let live = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) optsRef.current.onFinal(res[0].transcript.trim());
            else live += res[0].transcript;
          }
          setInterim(live);
        };
        r.onerror = (e) => {
          if (e.error !== "aborted" && e.error !== "no-speech") optsRef.current.onError?.(`Speech recognition: ${e.error}`);
        };
        r.onend = () => {
          closeMeter();
          setListening(false);
          setInterim("");
          if (media.current?.state === "recording") media.current.stop();
        };
        r.start();
        rec.current = r;
        if (optsRef.current.onAudio && canRecord()) await startRecorder(false).catch(() => undefined);
        else await openMeter();
      }
      setListening(true);
    } catch (e) {
      optsRef.current.onError?.((e as Error).message || "Microphone unavailable");
      setListening(false);
    }
  }, [startRecorder, openMeter, closeMeter]);

  const stop = useCallback(() => {
    rec.current?.stop();
    rec.current = null;
    if (media.current?.state === "recording") media.current.stop();
    media.current = null;
    closeMeter();
    setListening(false);
    setInterim("");
  }, [closeMeter]);

  useEffect(() => () => {
    rec.current?.abort();
    if (media.current?.state === "recording") media.current.stop();
    meterStream.current?.getTracks().forEach((t) => t.stop());
  }, []);

  return { listening, interim, transcribing, supported, stream, start, stop };
}
