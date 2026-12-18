"use client";

import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { ArrowDownToLine, ArrowUpToLine, Pencil } from "lucide-react";
import { toast } from "sonner";
import type { JSONNode } from "@/lib/citations/render";
import { api } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import { MicButton } from "@/features/voice/mic-button";

/** The researcher's own section: their argument, disagreements, what's missing. */
export function Commentary({
  collectionId,
  initial,
  position,
  onPosition,
}: {
  collectionId: string;
  initial: JSONNode | null;
  position: "top" | "bottom";
  onPosition: (p: "top" | "bottom") => void;
}) {
  const [editing, setEditing] = useState(false);
  const [empty, setEmpty] = useState(!initial);
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);
  const editor = useEditor({
    immediatelyRender: false,
    editable: false,
    content: initial ?? undefined,
    extensions: [StarterKit.configure({ link: false, codeBlock: false, heading: { levels: [3, 4] } }), Placeholder.configure({ placeholder: "Your argument, your disagreements, what the papers miss…" })],
    editorProps: { attributes: { class: "paper-prose min-h-24 focus:outline-none", "aria-label": "Researcher's commentary" } },
    onUpdate: () => {
      dirty.current = true;
    },
  });
  useEffect(() => {
    editor?.setEditable(editing);
    if (editing) editor?.commands.focus("end");
  }, [editor, editing]);

  async function save() {
    if (!editor) return;
    setSaving(true);
    try {
      const isEmpty = editor.isEmpty;
      if (dirty.current) await api(`/api/research/${collectionId}/synthesis`, { method: "PATCH", body: { commentary: isEmpty ? null : editor.getJSON() } });
      dirty.current = false;
      setEmpty(isEmpty);
      setEditing(false);
      toast.success("Commentary saved");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function move(p: "top" | "bottom") {
    onPosition(p);
    await api(`/api/research/${collectionId}/synthesis`, { method: "PATCH", body: { commentary_position: p } }).catch((e: Error) => toast.error(e.message));
  }

  return (
    <section aria-label="Researcher's commentary" className="rounded-lg border border-dashed bg-muted/30 px-4 py-4 md:px-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="kicker">Researcher&apos;s commentary</h2>
        <div className="flex items-center gap-1">
          <Button size="icon-xs" variant="ghost" aria-label={position === "top" ? "Move to bottom" : "Move to top"} title={position === "top" ? "Show at the bottom" : "Show at the top"} onClick={() => move(position === "top" ? "bottom" : "top")}>
            {position === "top" ? <ArrowDownToLine /> : <ArrowUpToLine />}
          </Button>
          {editing ? (
            <>
              <MicButton onText={(t) => editor?.chain().focus("end").insertContent(` ${t}`).run()} />
              <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button size="xs" onClick={save} disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
            </>
          ) : (
            <Button size="xs" variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> {empty ? "Write" : "Edit"}
            </Button>
          )}
        </div>
      </div>
      {empty && !editing ? <p className="font-serif text-sm text-muted-foreground italic">Only you write this part. Add your own argument, where you disagree, and what is missing.</p> : <EditorContent editor={editor} />}
    </section>
  );
}
