"use client";

import { useEffect, useState } from "react";
import { Highlighter, LocateFixed, MessageSquare, Trash2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MicButton } from "@/features/voice/mic-button";
import { cn } from "@/lib/utils";
import type { Annotation } from "./types";

import { confirmDialog } from "@/components/confirm-dialog";
/** Uploads a voice note clip to the user's private audio folder. */
async function uploadClip(blob: Blob): Promise<string | null> {
  const sb = createClient();
  const { data } = await sb.auth.getUser();
  if (!data.user) return null;
  const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
  const path = `${data.user.id}/notes/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage
    .from("audio")
    .upload(path, blob, { contentType: blob.type || "audio/webm" });
  return error ? null : path;
}

function ClipPlayer({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    createClient()
      .storage.from("audio")
      .createSignedUrl(path, 3600)
      .then(({ data }) => live && setUrl(data?.signedUrl ?? null));
    return () => {
      live = false;
    };
  }, [path]);
  if (!url)
    return (
      <span className="meta inline-flex items-center gap-1">
        <Volume2 className="size-3" /> voice clip
      </span>
    );
  return <audio controls src={url} className="h-8 w-full" preload="none" />;
}

function NoteCard({
  a,
  active,
  onSelect,
  onJump,
  onChanged,
  onDeleted,
}: {
  a: Annotation;
  active: boolean;
  onSelect: () => void;
  onJump?: () => void;
  onChanged: (a: Annotation) => void;
  onDeleted: (id: string) => void;
}) {
  const [body, setBody] = useState(a.body ?? "");
  const [saving, setSaving] = useState(false);
  const dirty = body !== (a.body ?? "");

  async function save() {
    setSaving(true);
    try {
      const r = await api<{ annotation: Annotation }>(`/api/annotations/${a.id}`, {
        method: "PATCH",
        body: { body: body.trim() || null },
      });
      onChanged(r.annotation);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!(await confirmDialog({ title: "Delete this note?", destructive: true }))) return;
    try {
      await api(`/api/annotations/${a.id}`, { method: "DELETE" });
      onDeleted(a.id);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <li
      id={`ann-${a.id}`}
      className={cn(
        "space-y-2 rounded-md border p-3 transition-colors",
        active ? "border-cite/60 bg-cite/5" : "bg-card",
      )}
      onClick={onSelect}
    >
      <div className="flex items-start gap-2">
        {a.kind === "note" ? (
          <MessageSquare className="text-chart-2 mt-0.5 size-3.5 shrink-0" />
        ) : (
          <Highlighter className="text-warn mt-0.5 size-3.5 shrink-0" />
        )}
        <button
          type="button"
          onClick={(e) => (e.stopPropagation(), onSelect(), onJump?.())}
          className="group flex-1 text-left"
          title="Show this passage in the text"
          aria-label={`Show in text: ${a.anchor.quote.replace(/￼/g, "").slice(0, 80)}`}
        >
          <blockquote className="text-muted-foreground group-hover:text-foreground line-clamp-3 font-serif text-sm italic">
            “{a.anchor.quote.replace(/￼/g, "")}”
          </blockquote>
          <span className="meta text-cite mt-1 inline-flex items-center gap-1 opacity-70 group-hover:opacity-100">
            <LocateFixed className="size-3" /> show in text
          </span>
        </button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Delete annotation"
          onClick={(e) => (e.stopPropagation(), remove())}
        >
          <Trash2 />
        </Button>
      </div>
      {a.kind === "note" && (
        <>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Your note…"
            rows={3}
            className="font-serif text-sm"
            aria-label="Note text"
          />
          {a.audio_url && <ClipPlayer path={a.audio_url} />}
          <div className="flex items-center justify-between gap-2">
            <MicButton label="Dictate note" onText={(t) => setBody((b) => (b ? `${b} ${t}` : t))} />
            <Button size="xs" disabled={!dirty || saving} onClick={save}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </>
      )}
      <p className="meta">{new Date(a.created_at).toLocaleString()}</p>
    </li>
  );
}

/** Composer for a new note: typed or spoken, optionally keeping the audio. */
export function NoteComposer({
  quote,
  onSave,
  onCancel,
}: {
  quote: string;
  onSave: (body: string, audioPath: string | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [body, setBody] = useState("");
  const [clip, setClip] = useState<Blob | null>(null);
  const [keepClip, setKeepClip] = useState(true);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const path = clip && keepClip ? await uploadClip(clip) : null;
      if (clip && keepClip && !path)
        toast.error("Couldn't upload the voice clip; saving the text only.");
      await onSave(body.trim(), path);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border-cite/50 bg-card space-y-2 rounded-md border p-3">
      <blockquote className="text-muted-foreground line-clamp-3 font-serif text-sm italic">
        “{quote.replace(/￼/g, "")}”
      </blockquote>
      <Textarea
        autoFocus
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Type or speak your note…"
        rows={4}
        className="font-serif text-sm"
        aria-label="New note"
      />
      {clip && (
        <label className="meta flex items-center gap-2">
          <input
            type="checkbox"
            checked={keepClip}
            onChange={(e) => setKeepClip(e.target.checked)}
          />{" "}
          keep the audio clip ({Math.round(clip.size / 1024)} KB)
        </label>
      )}
      <div className="flex items-center justify-between gap-2">
        <MicButton
          label="Speak note"
          onText={(t) => setBody((b) => (b ? `${b} ${t}` : t))}
          onAudio={setClip}
        />
        <div className="flex gap-2">
          <Button size="xs" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="xs" onClick={save} disabled={busy || (!body.trim() && !clip)}>
            {busy ? "Saving…" : "Add note"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function AnnotationsPanel({
  annotations,
  activeId,
  onSelect,
  onJump,
  onChanged,
  onDeleted,
  composer,
}: {
  annotations: Annotation[];
  activeId: string | null;
  onSelect: (id: string) => void;
  /** Scrolls the text to this highlight. */
  onJump?: (id: string) => void;
  onChanged: (a: Annotation) => void;
  onDeleted: (id: string) => void;
  composer?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <p className="kicker">Margin · {annotations.length}</p>
      {composer}
      {!annotations.length && !composer && (
        <p className="text-muted-foreground font-serif text-sm">
          Select text in the synthesis to highlight it or add a note.
        </p>
      )}
      <ul className="space-y-2">
        {annotations.map((a) => (
          <NoteCard
            key={a.id}
            a={a}
            active={a.id === activeId}
            onSelect={() => onSelect(a.id)}
            onJump={onJump ? () => onJump(a.id) : undefined}
            onChanged={onChanged}
            onDeleted={onDeleted}
          />
        ))}
      </ul>
    </div>
  );
}
