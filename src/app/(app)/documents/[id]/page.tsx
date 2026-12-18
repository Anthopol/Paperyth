import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { PaperNote } from "@/lib/llm/prompts/note";
import { NoteBrief } from "@/features/papers/note-brief";
import { SourceBadge } from "@/features/papers/badges";

export const metadata: Metadata = { title: "Uploaded document" };

/** Private page for an uploaded PDF (RLS: owner only). */
export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("user_documents").select("id, title, authors, year, created_at").eq("id", id).maybeSingle();
  if (!data) notFound();
  const doc = data as { title: string; authors: string | null; year: number | null; created_at: string };
  const { data: n } = await supabase.from("document_notes").select("note").eq("document_id", id).maybeSingle();
  const note = (n as { note: PaperNote } | null)?.note;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <p className="kicker">your upload · private</p>
      <h1 className="mt-1 font-serif text-2xl md:text-3xl">{doc.title}</h1>
      <p className="meta mt-2">
        {doc.authors ?? "Unknown author"} · {doc.year ?? "n.d."} · uploaded {new Date(doc.created_at).toLocaleDateString()}
      </p>
      <div className="mt-3">
        <SourceBadge kind="uploaded" />
      </div>
      <div className="mt-8 border-t pt-6">{note ? <NoteBrief note={note} /> : <p className="text-muted-foreground">The brief is written when this document is used in a synthesis.</p>}</div>
    </div>
  );
}
