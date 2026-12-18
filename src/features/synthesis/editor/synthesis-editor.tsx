"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import { Highlighter, MessageSquarePlus, Quote } from "lucide-react";
import type { JSONNode } from "@/lib/citations/render";
import { makeAnchor, resolveAnchor, type Anchor } from "@/lib/annotations/anchor";
import { Button } from "@/components/ui/button";
import { Citation } from "./citation";
import { Annotations, annotationKey, type DecoSpec } from "./annotations";
import { flatten, toDocRange, toTextRange } from "./flatten";
import type { Annotation } from "../types";

export type SynthesisEditorHandle = {
  editor: Editor | null;
  getDoc: () => JSONNode | null;
  /** Current offsets of each annotation (for re-saving anchors after edits). */
  currentAnchors: () => Map<string, Anchor>;
};

export function SynthesisEditor({
  doc,
  editable,
  annotations,
  onChange,
  onAnnotate,
  onOpenAnnotation,
  onCite,
  ref,
}: {
  doc: JSONNode;
  editable: boolean;
  annotations: Annotation[];
  onChange?: () => void;
  onAnnotate?: (kind: "highlight" | "note", anchor: Anchor) => void;
  onOpenAnnotation?: (id: string) => void;
  onCite?: () => void;
  ref?: Ref<SynthesisEditorHandle>;
}) {
  const changeRef = useRef(onChange);
  useEffect(() => {
    changeRef.current = onChange;
  });

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    content: doc,
    extensions: [
      StarterKit.configure({ link: false, codeBlock: false, heading: { levels: [2, 3, 4] } }),
      Placeholder.configure({ placeholder: "Write…" }),
      Citation,
      Annotations,
    ],
    editorProps: {
      attributes: { class: "paper-prose focus:outline-none", "aria-label": "Synthesis" },
      handleClickOn: (_view, _pos, node, _np, event) => {
        // in edit mode, a click on a chip selects it rather than navigating
        if (node.type.name === "citation" && editable) {
          event.preventDefault();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ transaction }) => {
      if (transaction.docChanged) changeRef.current?.();
    },
  });

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // draw annotations
  useEffect(() => {
    if (!editor) return;
    const flat = flatten(editor.state.doc);
    const specs: DecoSpec[] = [];
    for (const a of annotations) {
      const r = resolveAnchor(flat.text, a.anchor);
      const d = r && toDocRange(flat, r.from, r.to);
      if (d) specs.push({ id: a.id, from: d.from, to: d.to, kind: a.kind, color: a.color });
    }
    editor.view.dispatch(editor.state.tr.setMeta(annotationKey, specs).setMeta("addToHistory", false));
  }, [editor, annotations]);

  useImperativeHandle(
    ref,
    () => ({
      editor,
      getDoc: () => (editor ? (editor.getJSON() as JSONNode) : null),
      currentAnchors: () => {
        const out = new Map<string, Anchor>();
        if (!editor) return out;
        const flat = flatten(editor.state.doc);
        const set = annotationKey.getState(editor.state);
        set?.find().forEach((d) => {
          const id = (d.spec as { id?: string }).id;
          if (!id) return;
          const r = toTextRange(flat, d.from, d.to);
          if (r.to > r.from) out.set(id, makeAnchor(flat.text, r.from, r.to));
        });
        return out;
      },
    }),
    [editor],
  );

  function annotate(kind: "highlight" | "note") {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    const flat = flatten(editor.state.doc);
    const r = toTextRange(flat, from, to);
    if (r.to <= r.from) return;
    onAnnotate?.(kind, makeAnchor(flat.text, r.from, r.to));
    editor.commands.setTextSelection(to);
  }

  return (
    <>
      {editor && (
        <BubbleMenu
          editor={editor}
          shouldShow={({ state }) => !state.selection.empty && (!!onAnnotate || editable)}
          className="flex items-center gap-0.5 rounded-md border bg-popover p-0.5 shadow-md"
        >
          {onAnnotate && (
            <>
              <Button size="xs" variant="ghost" onClick={() => annotate("highlight")}>
                <Highlighter /> Highlight
              </Button>
              <Button size="xs" variant="ghost" onClick={() => annotate("note")}>
                <MessageSquarePlus /> Note
              </Button>
            </>
          )}
          {editable && onCite && (
            <Button size="xs" variant="ghost" onClick={onCite}>
              <Quote /> Cite
            </Button>
          )}
        </BubbleMenu>
      )}
      <div
        onClick={(e) => {
          const el = (e.target as HTMLElement).closest("mark[data-annotation]");
          if (el) onOpenAnnotation?.(el.getAttribute("data-annotation")!);
        }}
      >
        <EditorContent editor={editor} />
      </div>
    </>
  );
}
