"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import { api } from "@/lib/browser/api";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { SynthesisData } from "@/features/synthesis/types";
import type { PdfInput } from "./synthesis-pdf";

/** PDF preview and download. The renderer (~500 KB) loads only when asked. */
export function PdfDialog({ data }: { data: SynthesisData }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    let made: string | null = null;
    (async () => {
      const me = await api<{ profile: { display_name: string | null; username: string | null } }>("/api/me").catch(() => null);
      const { renderPdf } = await import("./synthesis-pdf");
      const s = data.synthesis;
      const c = data.collection;
      const input: PdfInput = {
        title: s.title,
        author: me?.profile.display_name ?? (me?.profile.username ? `@${me.profile.username}` : "Researcher"),
        date: new Date().toLocaleDateString("en", { year: "numeric", month: "long", day: "numeric" }),
        topic: c.topic,
        yearFrom: c.year_from,
        yearTo: c.year_to,
        level: c.level,
        doc: s.doc,
        commentary: s.commentary,
        commentaryPosition: s.commentary_position,
        references: data.references.map((r) => ({ alias: r.alias, label: r.label, title: r.title, authors: r.authors, year: r.year, venue: r.venue, doi: r.doi, url: r.oaUrl, abstractOnly: r.abstractOnly, uploaded: r.basis === "uploaded document" })),
      };
      const blob = await renderPdf(input);
      made = URL.createObjectURL(blob);
      if (live) setUrl(made);
    })().catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [open, data]);

  const name = `${data.synthesis.title.slice(0, 80).replace(/[^\w\- ]+/g, "").trim() || "synthesis"}.pdf`;
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => (setError(null), setOpen(true))}>
        <FileText /> PDF
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[90dvh] flex-col sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>PDF</DialogTitle>
          </DialogHeader>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!url && !error && (
            <p className="flex flex-1 items-center justify-center gap-2 font-serif text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Laying out pages…
            </p>
          )}
          {url && (
            <>
              <iframe src={url} title="PDF preview" className="hidden min-h-0 w-full flex-1 rounded border md:block" />
              <p className="meta md:hidden">Ready. Phones open PDFs in their own viewer.</p>
              <div className="flex justify-end">
                <a href={url} download={name} className={buttonVariants()}>
                  <Download /> Download PDF
                </a>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
