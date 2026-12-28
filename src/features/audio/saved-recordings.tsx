"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

import { confirmDialog } from "@/components/confirm-dialog";
type Asset = { id: string; mode: string; voice: string | null; chapters: { heading: string; start: number }[] | null; storage_path: string; size_bytes: number; duration_s: number | null; position_s: number; created_at: string };
type Usage = { usedBytes: number; limitBytes: number | null };

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function Recording({ a, onDelete }: { a: Asset; onDelete: () => Promise<void> | void }) {
  const [url, setUrl] = useState<string | null>(null);
  const ref = useRef<HTMLAudioElement>(null);
  const last = useRef(0);
  useEffect(() => {
    let live = true;
    createClient()
      .storage.from("audio")
      .createSignedUrl(a.storage_path, 6 * 3600)
      .then(({ data }) => live && setUrl(data?.signedUrl ?? null));
    return () => {
      live = false;
    };
  }, [a.storage_path]);

  const savePos = (force = false) => {
    const t = ref.current?.currentTime ?? 0;
    if (!force && Math.abs(t - last.current) < 15) return;
    last.current = t;
    void api(`/api/audio/${a.id}`, { method: "PATCH", body: { position_s: t } }).catch(() => undefined);
  };

  return (
    <li className="space-y-1.5 rounded-md border p-2">
      <div className="flex items-center justify-between gap-2">
        <p className="meta">
          {a.mode} · {a.duration_s ? mmss(a.duration_s) : "—"} · {mb(a.size_bytes)} · {new Date(a.created_at).toLocaleDateString()}
        </p>
        <Button size="icon-xs" variant="ghost" aria-label="Delete recording" onClick={onDelete}>
          <Trash2 />
        </Button>
      </div>
      {url ? (
        <audio
          ref={ref}
          controls
          preload="metadata"
          src={url}
          className="h-9 w-full"
          onLoadedMetadata={(e) => {
            if (a.position_s > 0) e.currentTarget.currentTime = a.position_s;
          }}
          onTimeUpdate={() => savePos()}
          onPause={() => savePos(true)}
        />
      ) : (
        <p className="meta">loading…</p>
      )}
      {a.chapters && a.chapters.length > 1 && (
        <details className="text-xs">
          <summary className="meta cursor-pointer">chapters</summary>
          <ol className="mt-1 space-y-0.5">
            {a.chapters.map((c, i) => (
              <li key={i}>
                <button
                  type="button"
                  className="w-full truncate text-left hover:underline"
                  onClick={() => {
                    if (ref.current) {
                      ref.current.currentTime = c.start;
                      void ref.current.play();
                    }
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
    </li>
  );
}

/** Saved MP3s for this synthesis or paper, with the user's cloud audio meter. */
export function SavedRecordings({ ownerType, ownerId }: { ownerType: string; ownerId: string }) {
  const [data, setData] = useState<{ assets: Asset[]; usage: Usage } | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api<{ assets: Asset[]; usage: Usage }>(`/api/audio?ownerType=${ownerType}&ownerId=${ownerId}`)
      .then((d) => live && setData(d))
      .catch(() => live && setData({ assets: [], usage: { usedBytes: 0, limitBytes: null } }));
    return () => {
      live = false;
    };
  }, [ownerType, ownerId, reload]);

  async function remove(id: string) {
    if (!(await confirmDialog({ title: "Delete this recording?", body: "The MP3 is removed from your cloud audio.", destructive: true }))) return;
    try {
      await api(`/api/audio/${id}`, { method: "DELETE" });
      setReload((r) => r + 1);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  if (!data) return <p className="meta">loading saved audio…</p>;
  const { usage } = data;
  const pct = usage.limitBytes ? Math.min(100, (usage.usedBytes / usage.limitBytes) * 100) : 0;
  return (
    <section className="space-y-2 border-t pt-3">
      <div className="flex items-center justify-between">
        <h3 className="kicker">Saved audio · {data.assets.length}</h3>
        <span className="meta">
          {mb(usage.usedBytes)}
          {usage.limitBytes ? ` of ${mb(usage.limitBytes)}` : ""}
        </span>
      </div>
      {usage.limitBytes ? (
        <div className="h-1 overflow-hidden rounded bg-muted" role="meter" aria-label="Cloud audio used" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
          <div className={pct > 90 ? "h-full bg-destructive" : "h-full bg-cite"} style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {data.assets.length ? (
        <ul className="max-h-64 space-y-2 overflow-y-auto">
          {data.assets.map((a) => (
            <Recording key={a.id} a={a} onDelete={() => remove(a.id)} />
          ))}
        </ul>
      ) : (
        <p className="meta">Nothing saved yet. While listening, use ☁ to keep an MP3.</p>
      )}
    </section>
  );
}
