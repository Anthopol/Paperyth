"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SourceBadge } from "@/features/papers/badges";
import type { Reference } from "./types";

/** Lists only the papers in this collection: citations can't be invented. */
export function CitationPicker({ open, onOpenChange, references, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; references: Reference[]; onPick: (r: Reference) => void }) {
  const [q, setQ] = useState("");
  const list = references.filter((r) => !q || `${r.label} ${r.title}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Cite a paper</DialogTitle>
          <DialogDescription>Only papers in this collection can be cited.</DialogDescription>
        </DialogHeader>
        <Input autoFocus placeholder="Filter by author, year or title" value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="-mx-2 max-h-[50vh] overflow-y-auto">
          {list.map((r) => (
            <li key={r.alias}>
              <button
                type="button"
                className="w-full rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                onClick={() => {
                  onPick(r);
                  onOpenChange(false);
                }}
              >
                <span className="flex items-center gap-2">
                  <span className="font-mono text-xs text-cite">{r.label}</span>
                  {r.abstractOnly && <SourceBadge kind="abstract" />}
                </span>
                <span className="mt-0.5 line-clamp-2 block font-serif text-sm">{r.title}</span>
              </button>
            </li>
          ))}
          {!list.length && <li className="meta px-2 py-4">No matching paper.</li>}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
