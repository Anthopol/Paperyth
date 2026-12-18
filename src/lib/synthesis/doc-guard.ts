import type { AliasInfo, JSONNode } from "@/lib/citations/render";
import { citationNode } from "@/lib/citations/render";

const ALLOWED_NODES = new Set([
  "doc", "paragraph", "heading", "text", "bulletList", "orderedList", "listItem", "blockquote", "hardBreak", "horizontalRule", "citation",
]);
const ALLOWED_MARKS = new Set(["bold", "italic", "strike", "code", "highlight", "underline"]);

/**
 * Server-side guard for an edited document: citations may be moved but never
 * invented. Any citation whose alias isn't in the collection is removed; the
 * attributes of valid ones are rewritten from the server's alias map (so a
 * pasted chip can't point at another paper). Unknown node/mark types are dropped.
 */
export function sanitizeDoc(doc: JSONNode, aliases: Map<string, AliasInfo>): { doc: JSONNode; removed: string[] } {
  const removed: string[] = [];
  const clean = (n: JSONNode): JSONNode | null => {
    if (!ALLOWED_NODES.has(n.type)) {
      // keep the text of unknown wrappers
      return n.content ? { type: "paragraph", content: n.content.map(clean).filter((x): x is JSONNode => x !== null) } : null;
    }
    if (n.type === "citation") {
      const alias = String(n.attrs?.alias ?? "").toUpperCase();
      const info = aliases.get(alias);
      if (!info) {
        removed.push(alias || "(empty)");
        return null;
      }
      return citationNode(info);
    }
    const out: JSONNode = { type: n.type };
    if (n.attrs) {
      if (n.type === "heading") out.attrs = { level: Math.min(4, Math.max(1, Number(n.attrs.level) || 2)) };
      else if (n.type === "orderedList") out.attrs = { start: Number(n.attrs.start) || 1 };
    }
    if (n.type === "text") {
      out.text = String(n.text ?? "").slice(0, 100_000);
      if (!out.text) return null;
      const marks = (n.marks ?? []).filter((m) => ALLOWED_MARKS.has(m.type)).map((m) => ({ type: m.type }));
      if (marks.length) out.marks = marks;
    }
    if (n.content) out.content = n.content.map(clean).filter((x): x is JSONNode => x !== null);
    return out;
  };
  const result = clean(doc.type === "doc" ? doc : { type: "doc", content: [doc] }) ?? { type: "doc", content: [] };
  return { doc: result, removed };
}

/** Rough size guard (JSON length) for documents sent by the browser. */
export const MAX_DOC_BYTES = 2_000_000;
