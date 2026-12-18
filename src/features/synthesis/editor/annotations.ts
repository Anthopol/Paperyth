import { Extension } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export type DecoSpec = { id: string; from: number; to: number; kind: "highlight" | "note"; color?: string | null };

export const annotationKey = new PluginKey<DecorationSet>("annotations");

/** Draws annotations as decorations (they live outside the document). */
export const Annotations = Extension.create({
  name: "annotations",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: annotationKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const specs = tr.getMeta(annotationKey) as DecoSpec[] | undefined;
            if (specs) {
              return DecorationSet.create(
                tr.doc,
                specs
                  .filter((s) => s.to > s.from && s.to <= tr.doc.content.size)
                  .map((s) =>
                    Decoration.inline(s.from, s.to, {
                      nodeName: "mark",
                      "data-annotation": s.id,
                      ...(s.kind === "note" ? { "data-note": "true" } : {}),
                      class: "cursor-pointer",
                    }, { id: s.id }),
                  ),
              );
            }
            return set.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return annotationKey.getState(state);
          },
        },
      }),
    ];
  },
});
