import { Node, mergeAttributes } from "@tiptap/react";

declare module "@tiptap/react" {
  interface Commands<ReturnType> {
    citation: {
      insertCitation: (attrs: { alias: string; paperId: string | null; documentId: string | null; label: string; abstractOnly: boolean }) => ReturnType;
    };
  }
}

/**
 * Inline citation chip. Atomic and draggable: a citation can be moved or
 * deleted, but the only way to add one is the picker, which lists collection
 * papers. The server re-checks every citation on save.
 */
export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes() {
    return {
      alias: { default: null },
      paperId: { default: null },
      documentId: { default: null },
      label: { default: "" },
      abstractOnly: { default: false },
    };
  },

  parseHTML() {
    return [
      {
        tag: "a[data-citation]",
        getAttrs: (el) => {
          const e = el as HTMLElement;
          return {
            alias: e.getAttribute("data-citation"),
            paperId: e.getAttribute("data-paper-id"),
            documentId: e.getAttribute("data-document-id"),
            label: e.textContent ?? "",
            abstractOnly: e.getAttribute("data-abstract-only") === "true",
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as { alias: string; paperId: string | null; documentId: string | null; label: string; abstractOnly: boolean };
    const href = a.paperId ? `/papers/${a.paperId}` : a.documentId ? `/documents/${a.documentId}` : "#";
    return [
      "a",
      mergeAttributes(HTMLAttributes, {
        href,
        class: "cite-chip",
        "data-citation": a.alias,
        "data-paper-id": a.paperId ?? "",
        "data-document-id": a.documentId ?? "",
        "data-abstract-only": String(Boolean(a.abstractOnly)),
        title: a.abstractOnly ? `${a.label} — abstract only` : a.label,
      }),
      a.label,
    ];
  },

  renderText({ node }) {
    return `(${node.attrs.label})`;
  },

  addCommands() {
    return {
      insertCitation:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs }),
    };
  },
});
