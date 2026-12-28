"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { docToText, type JSONNode } from "@/lib/citations/render";
import { diffBlocks, splitBlocks, type DiffOp } from "@/lib/synthesis/diff";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

import { confirmDialog } from "@/components/confirm-dialog";
/** "Compare with AI original": paragraph diff, plus revert. */
export function CompareDialog({ open, onOpenChange, collectionId, current, onReverted }: { open: boolean; onOpenChange: (o: boolean) => void; collectionId: string; current: JSONNode | null; onReverted: () => void }) {
  const [ops, setOps] = useState<DiffOp[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !current) return;
    let live = true;
    api<{ synthesis: { ai_original: JSONNode | null } }>(`/api/research/${collectionId}/synthesis?original=1`)
      .then((d) => {
        if (!live) return;
        const orig = d.synthesis.ai_original;
        if (!orig) return setErr("The AI original isn't available.");
        setOps(diffBlocks(splitBlocks(docToText(orig, "label")), splitBlocks(docToText(current, "label"))));
      })
      .catch((e: Error) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [open, current, collectionId]);

  async function revert() {
    if (!(await confirmDialog({ title: "Replace your edits with the AI original?", body: "Your annotations stay but may move.", confirmLabel: "Replace", destructive: true }))) return;
    try {
      await api(`/api/research/${collectionId}/synthesis/revert`, { method: "POST", body: {} });
      toast.success("Reverted to the AI original");
      onOpenChange(false);
      onReverted();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  const changed = ops?.filter((o) => o.type !== "same").length ?? 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Compare with AI original</DialogTitle>
          <DialogDescription className="font-mono text-xs">{ops ? `${changed} changed block${changed === 1 ? "" : "s"}` : "loading…"}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto pr-1">
          {err && <p className="text-sm text-destructive">{err}</p>}
          {ops?.map((o, i) => (
            <p
              key={i}
              className={cn(
                "rounded border-l-2 px-3 py-1.5 font-serif text-sm whitespace-pre-wrap",
                o.type === "same" && "border-transparent text-muted-foreground",
                o.type === "removed" && "border-destructive bg-destructive/5 line-through decoration-destructive/40",
                o.type === "added" && "border-ok bg-ok/5",
              )}
            >
              <span className="sr-only">{o.type === "added" ? "Added: " : o.type === "removed" ? "Removed: " : ""}</span>
              {o.text}
            </p>
          ))}
          {ops && !changed && <p className="meta">No changes: the text matches the AI original.</p>}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button variant="destructive" onClick={revert} disabled={!ops || !changed}>
            Revert to AI original
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
