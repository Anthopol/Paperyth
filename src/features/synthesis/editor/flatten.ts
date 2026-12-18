import type { Node as PMNode } from "@tiptap/pm/model";

/** Flattened text of a ProseMirror doc with a char → position map (citations count as one char). */
export type Flat = { text: string; pos: number[] };

export const OBJ = "￼";

export function flatten(doc: PMNode): Flat {
  let text = "";
  const pos: number[] = [];
  doc.descendants((node, p) => {
    if (node.isText) {
      const t = node.text ?? "";
      for (let i = 0; i < t.length; i++) {
        text += t[i];
        pos.push(p + i);
      }
      return false;
    }
    if (node.isInline && node.isAtom) {
      text += OBJ;
      pos.push(p);
      return false;
    }
    if (node.isTextblock && text.length && !text.endsWith("\n")) {
      text += "\n";
      pos.push(p);
    }
    return true;
  });
  return { text, pos };
}

/** Text offsets [from, to) → document positions. */
export function toDocRange(flat: Flat, from: number, to: number): { from: number; to: number } | null {
  if (from < 0 || to > flat.pos.length || to <= from) return null;
  return { from: flat.pos[from], to: flat.pos[to - 1] + 1 };
}

/** Document positions → text offsets. */
export function toTextRange(flat: Flat, from: number, to: number): { from: number; to: number } {
  let a = flat.pos.findIndex((p) => p >= from);
  if (a === -1) a = flat.pos.length;
  let b = flat.pos.findIndex((p) => p >= to);
  if (b === -1) b = flat.pos.length;
  return { from: a, to: b };
}
