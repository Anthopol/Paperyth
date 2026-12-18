import { z } from "zod";
import { json, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { loadSources } from "@/lib/synthesis/service";
import { sanitizeDoc, MAX_DOC_BYTES } from "@/lib/synthesis/doc-guard";
import { docToText, wordCount, type JSONNode } from "@/lib/citations/render";
import { HttpError } from "@/lib/errors";

type P = { id: string };

/** The synthesis with its references (kept papers) and annotations. ?original=1 adds the AI original. */
export const GET = withUser<P>(async ({ req, supabase, params }) => {
  const id = parseParams(params.id, uuid);
  const col = await loadCollection(supabase, id);
  const withOriginal = req.nextUrl.searchParams.get("original") === "1";
  const { data } = await supabase
    .from("syntheses")
    .select(`id, title, doc, commentary, commentary_position, word_count, visibility, public_slug, published_at, validation_report, updated_at${withOriginal ? ", ai_original" : ""}`)
    .eq("collection_id", id)
    .maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "No synthesis yet");
  const syn = data as unknown as { id: string };
  const [sources, ann] = await Promise.all([
    loadSources(supabase, id),
    supabase.from("annotations").select("*").eq("synthesis_id", syn.id).order("created_at"),
    supabase.from("collections").update({ last_opened_at: new Date().toISOString() }).eq("id", id),
  ]);
  const references = [...sources.values()]
    .sort((a, b) => Number(a.alias.slice(1)) - Number(b.alias.slice(1)))
    .map(({ note: _note, ...s }) => s); // eslint-disable-line @typescript-eslint/no-unused-vars
  return json({ synthesis: data, collection: { id: col.id, topic: col.topic, level: col.level, length: col.length, year_from: col.year_from, year_to: col.year_to, tags: col.tags, thesis: col.thesis, created_at: col.created_at }, references, annotations: ann.data ?? [] });
});

const docSchema = z.custom<JSONNode>((v) => typeof v === "object" && v !== null && typeof (v as JSONNode).type === "string");
const patchSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  doc: docSchema.optional(),
  commentary: docSchema.nullable().optional(),
  commentary_position: z.enum(["top", "bottom"]).optional(),
});

/** Saves edits. Citations are checked server-side: never invented, only moved. */
export const PATCH = withUser<P>(async ({ req, supabase, params }) => {
  const id = parseParams(params.id, uuid);
  await loadCollection(supabase, id);
  const raw = await req.text();
  if (raw.length > MAX_DOC_BYTES) throw new HttpError(413, "too_large", "Document is too large");
  const body = patchSchema.parse(JSON.parse(raw || "{}"));
  const patch: Record<string, unknown> = {};
  let removed: string[] = [];
  if (body.title) patch.title = body.title;
  if (body.doc) {
    const sources = await loadSources(supabase, id);
    const s = sanitizeDoc(body.doc, sources);
    removed = s.removed;
    const text = docToText(s.doc, "label");
    patch.doc = s.doc;
    patch.plain_text = text;
    patch.word_count = wordCount(docToText(s.doc, "none"));
  }
  if (body.commentary !== undefined) {
    if (body.commentary) {
      const s = sanitizeDoc(body.commentary, new Map());
      patch.commentary = s.doc;
      patch.commentary_text = docToText(s.doc, "none");
    } else {
      patch.commentary = null;
      patch.commentary_text = null;
    }
  }
  if (body.commentary_position) patch.commentary_position = body.commentary_position;
  if (!Object.keys(patch).length) return json({ ok: true });
  const { data, error } = await supabase.from("syntheses").update(patch).eq("collection_id", id).select("id, word_count, updated_at").single();
  if (error) throw error;
  return json({ ok: true, removedCitations: removed, ...(data as object) });
});
