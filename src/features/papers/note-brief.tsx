import type { PaperNote } from "@/lib/llm/prompts/note";
import { SourceBadge } from "./badges";

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="kicker">{title}</h3>
      <div className="font-serif leading-relaxed">{children}</div>
    </section>
  );
}

/** The structured brief: main argument, context, method, findings, key terms, why it matters. */
export function NoteBrief({ note }: { note: PaperNote }) {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <span className="meta">based on</span>
        <SourceBadge kind={note.basis === "full_text" ? "fulltext" : note.basis === "uploaded" ? "uploaded" : "abstract"} />
      </div>
      <Block title="main argument">
        <p className="text-lg">{note.main_argument}</p>
      </Block>
      {note.context && (
        <Block title="context">
          <p>{note.context}</p>
        </Block>
      )}
      {note.method && (
        <Block title="method">
          <p>{note.method}</p>
        </Block>
      )}
      <Block title="findings">
        <ol className="list-decimal space-y-1 pl-5">
          {note.findings.map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ol>
      </Block>
      {note.key_terms.length > 0 && (
        <Block title="key terms">
          <dl className="grid gap-2 sm:grid-cols-[minmax(8rem,auto)_1fr]">
            {note.key_terms.map((t) => (
              <div key={t.term} className="contents">
                <dt className="font-mono text-sm">{t.term}</dt>
                <dd className="text-muted-foreground">{t.meaning}</dd>
              </div>
            ))}
          </dl>
        </Block>
      )}
      {note.position_in_debate && (
        <Block title="position in the debate">
          <p>{note.position_in_debate}</p>
        </Block>
      )}
      {note.limitations && (
        <Block title="limitations">
          <p>{note.limitations}</p>
        </Block>
      )}
      {note.why_it_matters && (
        <Block title="why it matters">
          <p>{note.why_it_matters}</p>
        </Block>
      )}
    </div>
  );
}

/** Plain text of a note, for read-aloud. */
export function noteToText(title: string, note: PaperNote) {
  return [
    title,
    `Main argument. ${note.main_argument}`,
    note.context && `Context. ${note.context}`,
    note.method && `Method. ${note.method}`,
    `Findings. ${note.findings.join(" ")}`,
    note.why_it_matters && `Why it matters. ${note.why_it_matters}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
