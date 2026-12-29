"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  Headphones,
  ListMusic,
  Loader2,
  Lock,
  Pause,
  Play,
  Redo2,
  Undo2,
  UploadCloud,
  X,
} from "lucide-react";
import { useEntitlements } from "@/lib/browser/use-entitlements";
import { NOT_ON_PLAN } from "@/lib/plan-access";
import { toast } from "sonner";
import { api, ApiError, hhmm } from "@/lib/browser/api";
import { createClient } from "@/lib/supabase/client";
import { toItems, type Chapter, type Segment } from "@/lib/audio/narration";
import { VOICES } from "@/lib/tts/kokoro-browser";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelect } from "@/components/native-select";
import { cn } from "@/lib/utils";
import { fmtWait } from "@/lib/audio/buffering";
import { PlayerEngine, type PlayerState } from "./player-engine";
import { SavedRecordings } from "./saved-recordings";

type Mode = "narrator" | "podcast";
type OwnerType = "synthesis" | "paper";
type Session = { engine: PlayerEngine; mode: Mode; headings: string[]; voice: string };

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

const fmt = (s: number) => {
  const t = Math.max(0, Math.round(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

function quotaMessage(e: unknown) {
  if (e instanceof ApiError && e.status === 429) {
    const at = e.retryAfter;
    return e.code === "quota_exhausted"
      ? `The free AI models are busy${at ? ` — resumes at ${hhmm(at)}` : ""}.`
      : e.message;
  }
  return (e as Error).message;
}

/** Where the spoken script comes from: the API (owner) or the public page itself (visitors). */
type ScriptSource = {
  narrator(): Promise<{ chapters: Chapter[]; version: string }>;
  podcastHead(): Promise<{ headings: string[]; chapters: (Segment[] | null)[]; version: string }>;
  podcastChapter(i: number): Promise<Segment[]>;
};

function apiSource(ownerType: OwnerType, ownerId: string): ScriptSource {
  return {
    narrator: () => api("/api/audio/script", { body: { ownerType, ownerId, mode: "narrator" } }),
    podcastHead: () => api("/api/audio/script", { body: { ownerType, ownerId, mode: "podcast" } }),
    podcastChapter: (i) =>
      api<{ lines: Segment[] }>("/api/audio/script", {
        body: { ownerType, ownerId, mode: "podcast", chapter: i },
      }).then((r) => r.lines),
  };
}

/** A public page's own scripts: no requests, no AI. */
export type VisitorScripts = {
  narration: { version: string; chapters: Chapter[] };
  podcast: Segment[][] | null;
};
function visitorSource(v: VisitorScripts): ScriptSource {
  return {
    narrator: async () => v.narration,
    podcastHead: async () => {
      if (!v.podcast)
        throw new Error("The author hasn't made a podcast version of this synthesis.");
      return {
        headings: v.narration.chapters.map((c) => c.heading),
        chapters: v.podcast,
        version: v.narration.version,
      };
    },
    podcastChapter: async (i) => v.podcast?.[i] ?? [],
  };
}

/** Fetches the script and feeds it to the engine (podcast: chapter by chapter). */
async function feed(
  engine: PlayerEngine,
  source: ScriptSource,
  mode: Mode,
  onHeadings: (h: string[]) => void,
  onStart: () => void,
) {
  if (mode === "narrator") {
    const r = await source.narrator();
    onHeadings(r.chapters.map((c) => c.heading));
    engine.setVersion(r.version);
    engine.append(toItems(r.chapters), true);
    onStart();
    return;
  }
  const head = await source.podcastHead();
  onHeadings(head.headings);
  engine.setVersion(head.version);
  engine.setChapterCount(head.headings.length);
  let started = false;
  // Chapter scripts are written by the AI one request each: ask for the next two
  // while the current one is being voiced, so a slow network or model is hidden.
  const PREFETCH = 2;
  const fetches = new Map<number, Promise<Segment[]>>();
  const fetchChapter = (i: number) => {
    if (i >= head.headings.length) return;
    if (!fetches.has(i)) {
      const cached = head.chapters[i];
      const p = cached ? Promise.resolve(cached) : source.podcastChapter(i);
      p.catch(() => undefined); // handled when awaited
      fetches.set(i, p);
    }
  };
  for (let i = 0; i < head.headings.length; i++) {
    for (let k = i; k <= i + PREFETCH; k++) fetchChapter(k);
    let lines: Segment[];
    try {
      lines = await fetches.get(i)!;
    } catch (e) {
      toast.error(`${quotaMessage(e)} The podcast stops after chapter ${i}.`);
      break;
    }
    const items = toItems([{ heading: head.headings[i], segments: lines }]).map((it) => ({
      ...it,
      chapter: i,
    }));
    engine.append(items, i === head.headings.length - 1);
    if (!started) {
      started = true;
      onStart();
    }
  }
  engine.finishScript();
}

function MiniPlayer({
  session,
  title,
  onClose,
  ownerType,
  ownerId,
  onSaved,
  allowSave = true,
}: {
  session: Session;
  title: string;
  onClose: () => void;
  ownerType: OwnerType;
  ownerId: string;
  onSaved: () => void;
  /** Visitors listen only: no MP3 download, no cloud save. */
  allowSave?: boolean;
}) {
  const { engine, headings } = session;
  const s: PlayerState = useSyncExternalStore(engine.subscribe, engine.getState, engine.getState);
  const [busy, setBusy] = useState<string | null>(null);
  const ent = useEntitlements(allowSave);
  const cloudOff = ent !== null && ent.cloud_audio_mb <= 0;

  async function render(kind: "download" | "cloud") {
    setBusy("Preparing your MP3…");
    try {
      const t0 = Date.now();
      let d0: number | null = null;
      const out = await engine.renderMp3((d, t) => {
        d0 ??= d; // parts already generated while listening don't count toward the speed
        const pct = t ? Math.floor((d / t) * 100) : 0;
        const rate = (d - d0) / Math.max(1, (Date.now() - t0) / 1000);
        const left = rate > 0 && d - d0 >= 3 ? (t - d) / rate : null;
        setBusy(
          `Preparing your MP3 · ${pct}%${left !== null ? ` · about ${left < 90 ? `${Math.max(5, Math.round(left / 5) * 5)} s` : `${Math.round(left / 60)} min`} left` : ""}`,
        );
      });
      setBusy("Finishing the file…");
      const blob = new Blob([out.bytes.slice().buffer as ArrayBuffer], { type: "audio/mpeg" });
      if (kind === "download") {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${
          title
            .slice(0, 80)
            .replace(/[^\w\- ]+/g, "")
            .trim() || "paperyth"
        } (${session.mode}).mp3`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
      } else {
        setBusy("Uploading…");
        const r = await api<{ asset: { id: string }; uploadPath: string }>("/api/audio", {
          body: {
            ownerType,
            ownerId,
            mode: session.mode,
            voice: session.voice,
            size_bytes: blob.size,
            duration_s: Math.round(out.duration),
            chapters: headings.map((h, i) => ({ heading: h, start: out.starts[i] ?? 0 })),
          },
        });
        const { error } = await createClient()
          .storage.from("audio")
          .upload(r.uploadPath, blob, { contentType: "audio/mpeg", upsert: true });
        if (error) {
          await api(`/api/audio/${r.asset.id}`, { method: "DELETE" }).catch(() => undefined);
          throw new Error(`Upload failed: ${error.message}`);
        }
        toast.success("Saved to your cloud audio");
        onSaved();
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const playing = s.status === "playing";
  const waiting = s.status === "loading" || s.status === "buffering";
  return (
    <div
      role="region"
      aria-label="Audio player"
      className="bg-background/95 supports-[backdrop-filter]:bg-background/80 fixed inset-x-0 bottom-14 z-40 border-t shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur md:bottom-0"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 md:px-6">
        <div className="flex items-center gap-1">
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Back 15 seconds"
            onClick={() => engine.seek(-15)}
            disabled={!s.ready}
          >
            <Undo2 />
          </Button>
          <Button
            size="icon"
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => engine.toggle()}
            disabled={s.status === "error"}
          >
            {waiting ? <Loader2 className="animate-spin" /> : playing ? <Pause /> : <Play />}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Forward 15 seconds"
            onClick={() => engine.seek(15)}
            disabled={!s.ready}
          >
            <Redo2 />
          </Button>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-sm">{headings[s.chapter] ?? title}</p>
          <p className="meta truncate" aria-live="polite">
            {s.status === "loading"
              ? s.modelMb
                ? `getting the voice ready (first time only) · ${Math.round(s.modelMb.loaded)} of ${Math.round(s.modelMb.total)} MB`
                : "starting the voice…"
              : s.status === "buffering"
                ? s.startsIn === null
                  ? s.canPlayNow
                    ? "measuring this device's speed…"
                    : "generating speech…"
                  : `buffering so it won't stop · starts in ${fmtWait(s.startsIn)}`
                : s.status === "error"
                  ? s.error
                  : `${session.mode === "podcast" ? "podcast" : "narrator"} · ch ${s.chapter + 1}/${headings.length} · ${fmt(s.position)} / ${fmt(s.known)}${s.scriptDone && s.ready >= s.items ? "" : "+"}${s.device ? ` · ${s.device}` : ""}`}
          </p>
          {s.status === "buffering" && s.canPlayNow && s.startsIn !== null && (
            <button
              type="button"
              className="meta hover:text-foreground underline underline-offset-2"
              onClick={() => engine.playNow()}
            >
              play now anyway (may pause)
            </button>
          )}
          <div className="bg-muted mt-1 h-0.5 w-full overflow-hidden rounded" aria-hidden>
            <div
              className="bg-cite h-full transition-[width]"
              style={{ width: `${s.known ? Math.min(100, (s.position / s.known) * 100) : 0}%` }}
            />
          </div>
        </div>
        <div className="flex items-center gap-1">
          <NativeSelect
            aria-label="Speed"
            className="h-7 w-20 font-mono text-xs"
            value={s.speed}
            onChange={(e) => engine.setSpeed(Number(e.target.value))}
          >
            {SPEEDS.map((v) => (
              <option key={v} value={v}>
                {v}×
              </option>
            ))}
          </NativeSelect>
          <Popover>
            <PopoverTrigger
              render={<Button size="icon-sm" variant="ghost" aria-label="Chapters" />}
            >
              <ListMusic />
            </PopoverTrigger>
            <PopoverContent align="end" className="max-h-80 w-72 overflow-y-auto p-1">
              <p className="kicker px-2 py-1">Chapters</p>
              {headings.map((h, i) => (
                <button
                  key={i}
                  type="button"
                  className={cn(
                    "hover:bg-muted block w-full truncate rounded px-2 py-1.5 text-left font-serif text-sm",
                    i === s.chapter && "text-cite",
                  )}
                  onClick={() => engine.jumpChapter(i)}
                >
                  <span className="meta mr-2">{String(i + 1).padStart(2, "0")}</span>
                  {h}
                </button>
              ))}
            </PopoverContent>
          </Popover>
          {allowSave && (
            <>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Download MP3"
                title="Download MP3"
                disabled={!!busy || s.status === "loading"}
                onClick={() => render("download")}
              >
                <Download />
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Save to cloud"
                title={cloudOff ? `Save to cloud · ${NOT_ON_PLAN}` : "Save MP3 to your cloud audio"}
                disabled={!!busy || s.status === "loading" || cloudOff}
                onClick={() => render("cloud")}
              >
                <UploadCloud />
              </Button>
            </>
          )}
          <Button size="icon-sm" variant="ghost" aria-label="Close player" onClick={onClose}>
            <X />
          </Button>
        </div>
        {busy && <p className="meta w-full">{busy} · keep this tab open</p>}
      </div>
    </div>
  );
}

/** Read Aloud: pick a mode each time, then listen. Speech is generated on this device. */
export function ReadAloud({
  ownerType,
  ownerId,
  title,
  visitor,
  buttonVariant = "outline",
}: {
  ownerType: OwnerType;
  ownerId: string;
  title: string;
  /** Public page: the scripts come with the page; listen only (no saving, no AI). */
  visitor?: VisitorScripts;
  buttonVariant?: "outline" | "default";
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("narrator");
  const ent = useEntitlements(!visitor);
  const [voiceA, setVoiceA] = useState("af_heart");
  const [voiceB, setVoiceB] = useState("am_michael");
  const [session, setSession] = useState<Session | null>(null);
  const [savedKey, setSavedKey] = useState(0);
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => () => sessionRef.current?.engine.dispose(), []);
  // keep the end of the page reachable above the player bar
  useEffect(() => {
    if (!session) return;
    document.body.style.paddingBottom = "5rem";
    return () => {
      document.body.style.paddingBottom = "";
    };
  }, [session]);

  function close() {
    sessionRef.current?.engine.dispose();
    sessionRef.current = null;
    setSession(null);
  }

  function begin() {
    close();
    const voices = { A: voiceA, B: mode === "podcast" ? voiceB : voiceA };
    const engine = new PlayerEngine({
      voices,
      chapterCount: 0,
      storageKey: `paperyth:listen:${ownerId}:${mode}`,
    });
    const s: Session = {
      engine,
      mode,
      headings: [],
      voice: mode === "podcast" ? `${voiceA}+${voiceB}` : voiceA,
    };
    sessionRef.current = s;
    setSession(s);
    setOpen(false);
    feed(
      engine,
      visitor ? visitorSource(visitor) : apiSource(ownerType, ownerId),
      mode,
      (headings) => {
        s.headings = headings;
        engine.setChapterCount(headings.length);
        setSession({ ...s });
      },
      () => void engine.start(),
    ).catch((e) => {
      toast.error(quotaMessage(e));
      close();
    });
  }

  return (
    <>
      <Button variant={buttonVariant} size="sm" onClick={() => setOpen(true)}>
        <Headphones /> Listen
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Listen</DialogTitle>
            <DialogDescription>
              Speech is generated on this device. The first time, the voice downloads once (about 90
              MB; a faster 320 MB version on computers with a strong graphics card and fast
              internet). After that it starts in seconds.
            </DialogDescription>
          </DialogHeader>
          <fieldset className="grid grid-cols-2 gap-2">
            <legend className="sr-only">Mode</legend>
            {(
              [
                ["narrator", "One narrator", "Reads the text, citations spoken naturally."],
                [
                  "podcast",
                  "Two-host podcast",
                  visitor
                    ? "Two voices discuss the findings."
                    : "Two voices discuss the findings (uses AI).",
                ],
              ] as const
            ).map(([m, label, desc]) => {
              const noPodcast = m === "podcast" && !!visitor && !visitor.podcast;
              const locked =
                noPodcast || (m === "podcast" && !visitor && ent !== null && !ent.podcast_mode);
              const lockText = noPodcast
                ? "The author hasn't made a podcast version."
                : NOT_ON_PLAN;
              return (
                <label
                  key={m}
                  title={locked ? lockText : undefined}
                  className={cn(
                    "has-[:checked]:border-cite has-[:checked]:bg-cite/5 rounded-md border p-3 text-sm",
                    "has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2",
                    locked ? "cursor-not-allowed opacity-50" : "cursor-pointer",
                  )}
                >
                  <input
                    type="radio"
                    name="mode"
                    value={m}
                    checked={mode === m}
                    disabled={locked}
                    onChange={() => setMode(m)}
                    className="sr-only"
                  />
                  <span className="flex items-center gap-1.5 font-medium">
                    {label}
                    {locked && <Lock className="size-3" aria-hidden />}
                  </span>
                  <span className="text-muted-foreground mt-1 block text-xs">
                    {locked ? lockText : desc}
                  </span>
                </label>
              );
            })}
          </fieldset>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1 text-sm">
              <span className="meta">{mode === "podcast" ? "Host A" : "Voice"}</span>
              <NativeSelect value={voiceA} onChange={(e) => setVoiceA(e.target.value)}>
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
            {mode === "podcast" && (
              <label className="space-y-1 text-sm">
                <span className="meta">Host B</span>
                <NativeSelect value={voiceB} onChange={(e) => setVoiceB(e.target.value)}>
                  {VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </NativeSelect>
              </label>
            )}
          </div>
          <Button onClick={begin}>
            <Play /> Start listening
          </Button>
          {!visitor && <SavedRecordings key={savedKey} ownerType={ownerType} ownerId={ownerId} />}
        </DialogContent>
      </Dialog>
      {session &&
        typeof document !== "undefined" &&
        createPortal(
          <MiniPlayer
            session={session}
            title={title}
            ownerType={ownerType}
            ownerId={ownerId}
            onClose={close}
            onSaved={() => setSavedKey((k) => k + 1)}
            allowSave={!visitor}
          />,
          document.body,
        )}
    </>
  );
}
