"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink, FileText, Globe, Headphones, Lock, Share2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useEntitlements } from "@/lib/browser/use-entitlements";
import { NOT_ON_PLAN } from "@/lib/plan-access";
import { Input } from "@/components/ui/input";

/** Visibility toggle (private by default) and the public link. */
export function ShareDialog({
  collectionId,
  visibility,
  slug,
  onChanged,
}: {
  collectionId: string;
  visibility: string;
  slug: string | null;
  onChanged: () => void;
}) {
  // "Sharing settings" on the public page links here with ?share=1
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("share"),
  );
  const [busy, setBusy] = useState(false);
  const [extras, setExtras] = useState<{ listen: boolean; download: boolean } | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("share")) {
      const u = new URL(window.location.href);
      u.searchParams.delete("share");
      window.history.replaceState(null, "", u);
    }
  }, []);
  useEffect(() => {
    if (!open) return;
    let live = true;
    api<{ listen: boolean; download: boolean }>(`/api/research/${collectionId}/publish`)
      .then((r) => live && setExtras(r))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open, collectionId]);

  async function setExtra(key: "listen" | "download", value: boolean) {
    const prev = extras;
    setExtras((e) => (e ? { ...e, [key]: value } : e));
    try {
      await api(`/api/research/${collectionId}/publish`, { body: { [key]: value } });
    } catch (e) {
      setExtras(prev);
      toast.error((e as Error).message);
    }
  }
  const [state, setState] = useState({ visibility, slug });
  const url =
    state.slug && typeof window !== "undefined" ? `${window.location.origin}/r/${state.slug}` : "";
  const isPublic = state.visibility === "public";
  const ent = useEntitlements();
  // Making a page private again is always allowed; publishing needs the plan feature.
  const publishLocked = !isPublic && ent !== null && !ent.public_pages;

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      const r = await api<{ visibility: string; slug: string | null }>(
        `/api/research/${collectionId}/publish`,
        { body: { public: next } },
      );
      setState(r);
      toast.success(next ? "Published — anyone with the link can read it" : "Back to private");
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {isPublic ? <Globe /> : <Share2 />} Share
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Share</DialogTitle>
            <DialogDescription>
              Private by default. A public page shows your commentary, the synthesis, the references
              and your latest saved audio. Your notes, highlights and uploaded documents stay
              private.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-center justify-between gap-3 rounded-md border p-3">
            <span className="flex items-center gap-2 text-sm">
              {isPublic ? <Globe className="text-ok size-4" /> : <Lock className="size-4" />}
              {isPublic ? "Public page" : "Private"}
            </span>
            <Switch
              checked={isPublic}
              disabled={busy || publishLocked}
              onCheckedChange={(v) => toggle(Boolean(v))}
              aria-label="Public page"
            />
          </label>
          {publishLocked && <p className="meta">Public pages: {NOT_ON_PLAN.toLowerCase()}.</p>}
          <fieldset className="space-y-2" disabled={!extras}>
            <legend className="kicker mb-1">Visitors can</legend>
            <label className="flex items-center justify-between gap-3 rounded-md border p-3">
              <span className="text-sm">
                <span className="flex items-center gap-2">
                  <Headphones className="size-4" /> Listen
                </span>
                <span className="meta mt-0.5 block">
                  Voiced on their own device; your podcast version too, if you made one. Uses none
                  of your AI quota.
                </span>
              </span>
              <Switch
                checked={extras?.listen ?? true}
                onCheckedChange={(v) => setExtra("listen", Boolean(v))}
                aria-label="Visitors can listen"
              />
            </label>
            <label className="flex items-center justify-between gap-3 rounded-md border p-3">
              <span className="text-sm">
                <span className="flex items-center gap-2">
                  <FileText className="size-4" /> Download a PDF
                </span>
                <span className="meta mt-0.5 block">
                  The same academic layout as your own export.
                </span>
              </span>
              <Switch
                checked={extras?.download ?? true}
                onCheckedChange={(v) => setExtra("download", Boolean(v))}
                aria-label="Visitors can download a PDF"
              />
            </label>
          </fieldset>
          {isPublic && url && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="font-mono text-xs"
                  aria-label="Public link"
                />
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Copy link"
                  onClick={() =>
                    navigator.clipboard.writeText(url).then(() => toast.success("Link copied"))
                  }
                >
                  <Copy />
                </Button>
              </div>
              <div className="flex gap-2">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="meta hover:text-foreground inline-flex items-center gap-1"
                >
                  open <ExternalLink className="size-3" />
                </a>
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <button
                    type="button"
                    className="meta hover:text-foreground"
                    onClick={() => navigator.share({ url }).catch(() => undefined)}
                  >
                    share…
                  </button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
