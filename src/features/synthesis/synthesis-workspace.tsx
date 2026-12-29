"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  BookOpenText,
  GitCompareArrows,
  MessageSquare,
  PencilLine,
  Quote,
  Save,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { docAliases } from "@/lib/citations/render";
import type { Anchor } from "@/lib/annotations/anchor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SynthesisEditor, type SynthesisEditorHandle } from "./editor/synthesis-editor";
import { CitationPicker } from "./citation-picker";
import { References } from "./references";
import { Commentary } from "./commentary";
import { CompareDialog } from "./compare";
import { AnnotationsPanel, NoteComposer } from "./annotations-panel";
import { SynthesisActions } from "./actions";
import { Contents, ReadingOptions, ReadingProgress } from "@/features/reading/reading-tools";
import { readingMinutes } from "@/features/reading/reading-time";
import type { Annotation, SynthesisData } from "./types";

import { confirmDialog } from "@/components/confirm-dialog";
const LEVEL = { beginner: "Beginner", professional: "Professional" } as Record<string, string>;

function subscribeWide(cb: () => void) {
  const m = window.matchMedia("(min-width: 1024px)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
const useWide = () =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );

export function SynthesisWorkspace({ collectionId }: { collectionId: string }) {
  const [data, setData] = useState<SynthesisData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<"read" | "edit">("read");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [picker, setPicker] = useState(false);
  const [compare, setCompare] = useState(false);
  const [pending, setPending] = useState<Anchor | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [position, setPosition] = useState<"top" | "bottom">("bottom");
  const editorRef = useRef<SynthesisEditorHandle>(null);
  const wide = useWide();

  useEffect(() => {
    let live = true;
    api<SynthesisData>(`/api/research/${collectionId}/synthesis`)
      .then((d) => {
        if (!live) return;
        setData(d);
        setTitle(d.synthesis.title);
        setPosition(d.synthesis.commentary_position);
      })
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [collectionId, reload]);

  // quiz feedback links to #section-N: scroll to that section once the editor has rendered
  useEffect(() => {
    if (!data) return;
    const m = /^#section-(\d+)$/.exec(window.location.hash);
    if (!m) return;
    const t = setTimeout(() => {
      const offset = data.synthesis.doc.content?.[0]?.type === "heading" ? 0 : 1;
      const h2 = document.querySelectorAll(".paper-prose h2");
      const el = h2[Number(m[1]) - offset] ?? document.querySelector(".paper-prose");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 300);
    return () => clearTimeout(t);
  }, [data]);

  // warn before leaving with unsaved edits
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const cited = useMemo(() => new Set(data ? docAliases(data.synthesis.doc) : []), [data]);
  const setAnnotations = useCallback(
    (f: (a: Annotation[]) => Annotation[]) =>
      setData((d) => (d ? { ...d, annotations: f(d.annotations) } : d)),
    [],
  );

  async function save() {
    const doc = editorRef.current?.getDoc();
    if (!doc || !data) return;
    setSaving(true);
    try {
      const r = await api<{ removedCitations: string[] }>(
        `/api/research/${collectionId}/synthesis`,
        {
          method: "PATCH",
          body: {
            doc,
            ...(title.trim() && title !== data.synthesis.title ? { title: title.trim() } : {}),
          },
        },
      );
      if (r.removedCitations?.length)
        toast.warning(
          `${r.removedCitations.length} citation(s) weren't in this collection and were removed.`,
        );
      // re-save anchors that moved with the edits
      const now = editorRef.current?.currentAnchors() ?? new Map<string, Anchor>();
      await Promise.all(
        data.annotations
          .filter((a) => {
            const n = now.get(a.id);
            return (
              n && (n.from !== a.anchor.from || n.to !== a.anchor.to || n.quote !== a.anchor.quote)
            );
          })
          .map((a) =>
            api(`/api/annotations/${a.id}`, {
              method: "PATCH",
              body: { anchor: now.get(a.id) },
            }).catch(() => undefined),
          ),
      );
      setDirty(false);
      setMode("read");
      toast.success("Saved");
      setReload((x) => x + 1);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function cancelEdit() {
    if (
      dirty &&
      !(await confirmDialog({
        title: "Discard your unsaved edits?",
        confirmLabel: "Discard",
        destructive: true,
      }))
    )
      return;
    setDirty(false);
    setMode("read");
    setTitle(data?.synthesis.title ?? "");
    setVersion((v) => v + 1); // remount the editor with the saved doc
  }

  async function addAnnotation(
    kind: "highlight" | "note",
    anchor: Anchor,
    body?: string,
    audioPath?: string | null,
  ) {
    if (!data) return;
    try {
      const r = await api<{ annotation: Annotation }>(
        `/api/syntheses/${data.synthesis.id}/annotations`,
        { body: { kind, anchor, body: body || null, audio_url: audioPath ?? null } },
      );
      setAnnotations((a) => [...a, r.annotation]);
      setActiveId(r.annotation.id);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function onAnnotate(kind: "highlight" | "note", anchor: Anchor) {
    if (kind === "highlight") return void addAnnotation("highlight", anchor);
    setPending(anchor);
    if (!wide) setSheet(true);
  }

  function openAnnotation(id: string) {
    setActiveId(id);
    if (!wide) setSheet(true);
    else
      document
        .getElementById(`ann-${id}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  /** Scrolls the text to a highlight and flashes it (from the margin or the notes sheet). */
  function jumpTo(id: string) {
    setActiveId(id);
    const go = () => {
      const marks = document.querySelectorAll<HTMLElement>(
        `mark[data-annotation="${CSS.escape(id)}"]`,
      );
      const first = marks[0];
      if (!first) {
        toast.info("That passage is no longer in the text (it was edited).");
        return;
      }
      first.scrollIntoView({ behavior: "smooth", block: "center" });
      marks.forEach((m) => {
        m.classList.remove("ann-flash");
        void m.offsetWidth; // restart the animation
        m.classList.add("ann-flash");
        setTimeout(() => m.classList.remove("ann-flash"), 1900);
      });
    };
    if (!wide && sheet) {
      setSheet(false);
      setTimeout(go, 250); // let the sheet close first
    } else go();
  }

  if (error) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <TriangleAlert className="text-destructive mx-auto size-6" />
        <p className="mt-3 font-serif text-xl">{error}</p>
        <Button
          variant="outline"
          className="mt-4"
          onClick={() => (setError(null), setReload((x) => x + 1))}
        >
          Try again
        </Button>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-10 w-3/4" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-4 w-full" />
        ))}
      </div>
    );
  }

  const { synthesis: s, collection: c, references } = data;
  const commentary = (
    <Commentary
      key={`c-${reload}`}
      collectionId={collectionId}
      initial={s.commentary}
      position={position}
      onPosition={setPosition}
    />
  );
  const panel = (
    <AnnotationsPanel
      annotations={data.annotations}
      activeId={activeId}
      onSelect={setActiveId}
      onJump={jumpTo}
      onChanged={(a) => setAnnotations((list) => list.map((x) => (x.id === a.id ? a : x)))}
      onDeleted={(id) => setAnnotations((list) => list.filter((x) => x.id !== id))}
      composer={
        pending ? (
          <NoteComposer
            quote={pending.quote}
            onCancel={() => setPending(null)}
            onSave={async (body, audio) => {
              await addAnnotation("note", pending, body, audio);
              setPending(null);
            }}
          />
        ) : undefined
      }
    />
  );

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-6 md:px-8 lg:grid-cols-[minmax(0,1fr)_300px] xl:gap-12">
      <ReadingProgress targetId="synthesis-article" />
      <article id="synthesis-article" className="min-w-0 space-y-6">
        <header className="space-y-3 border-b pb-4">
          <p className="kicker flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>Synthesis</span>
            <span>{LEVEL[c.level] ?? c.level}</span>
            <span>{c.length}</span>
            {c.year_from || c.year_to ? (
              <span>{`${c.year_from ?? "…"}–${c.year_to ?? "…"}`}</span>
            ) : null}
            <span>{references.length} papers</span>
            {s.word_count ? <span>{s.word_count.toLocaleString()} words</span> : null}
            {readingMinutes(s.word_count) ? (
              <span>~{readingMinutes(s.word_count)} min read</span>
            ) : null}
            <span className={s.visibility === "public" ? "text-ok" : ""}>{s.visibility}</span>
          </p>
          {mode === "edit" ? (
            <Input
              value={title}
              onChange={(e) => (setTitle(e.target.value), setDirty(true))}
              className="h-auto py-1 font-serif text-2xl md:text-3xl"
              aria-label="Title"
            />
          ) : (
            <h1 className="font-serif text-2xl leading-tight text-balance md:text-4xl">
              {s.title}
            </h1>
          )}
          {c.tags?.length ? (
            <p className="flex flex-wrap gap-1.5">
              {c.tags.map((t) => (
                <Link
                  key={t}
                  href={`/library?tag=${encodeURIComponent(t)}`}
                  className="text-muted-foreground hover:text-foreground rounded-sm border px-1.5 py-0.5 font-mono text-[11px]"
                >
                  #{t}
                </Link>
              ))}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {mode === "read" ? (
              <>
                <Button size="sm" variant="outline" onClick={() => setMode("edit")}>
                  <PencilLine /> Edit
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCompare(true)}>
                  <GitCompareArrows /> Compare with AI original
                </Button>
                <SynthesisActions data={data} onChanged={() => setReload((x) => x + 1)} />
              </>
            ) : (
              <>
                <Button size="sm" onClick={save} disabled={saving}>
                  <Save /> {saving ? "Saving…" : "Save"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setPicker(true)}>
                  <Quote /> Cite
                </Button>
                <Button size="sm" variant="ghost" onClick={cancelEdit}>
                  <X /> Cancel
                </Button>
                <span className="meta">
                  {dirty ? "unsaved changes" : "editing"} · citations can be moved, not invented
                </span>
              </>
            )}
            {mode === "read" && <ReadingOptions className={wide ? "ml-auto" : ""} />}
            {!wide && (
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSheet(true)}>
                <MessageSquare /> {data.annotations.length}
              </Button>
            )}
          </div>
        </header>

        {!wide && mode === "read" && <Contents rootId="synthesis-article" variant="collapsible" />}

        {position === "top" && commentary}

        <SynthesisEditor
          key={`${version}-${reload}`}
          ref={editorRef}
          doc={s.doc}
          editable={mode === "edit"}
          annotations={data.annotations}
          onChange={() => setDirty(true)}
          onAnnotate={mode === "read" ? onAnnotate : undefined}
          onOpenAnnotation={openAnnotation}
          onCite={() => setPicker(true)}
        />

        {position === "bottom" && commentary}

        <References references={references} cited={cited} />
        <p className="meta flex items-center gap-1.5 border-t pt-3">
          <BookOpenText className="size-3.5" /> Citations marked{" "}
          <span className="text-warn">abs</span> are based on the abstract only.
        </p>
      </article>

      {wide ? (
        <aside className="sticky top-4 hidden max-h-[calc(100dvh-2rem)] space-y-6 self-start overflow-y-auto lg:block">
          {mode === "read" && (
            <Contents rootId="synthesis-article" variant="rail" className="border-b pb-5" />
          )}
          {panel}
        </aside>
      ) : (
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Highlights and notes</SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-6">{panel}</div>
          </SheetContent>
        </Sheet>
      )}

      <CitationPicker
        open={picker}
        onOpenChange={setPicker}
        references={references}
        onPick={(r) =>
          editorRef.current?.editor
            ?.chain()
            .focus()
            .insertCitation({
              alias: r.alias,
              paperId: r.paperId,
              documentId: r.documentId,
              label: r.label,
              abstractOnly: r.abstractOnly,
            })
            .run()
        }
      />
      <CompareDialog
        open={compare}
        onOpenChange={setCompare}
        collectionId={collectionId}
        current={s.doc}
        onReverted={() => setReload((x) => x + 1)}
      />
    </div>
  );
}
