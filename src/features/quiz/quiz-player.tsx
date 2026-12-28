"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronRight, RotateCcw, X } from "lucide-react";
import { api, ApiError, hhmm } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MicButton } from "@/features/voice/mic-button";
import { cn } from "@/lib/utils";
import type { GradeResult, PlayItem, RefMap } from "./types";

const TYPE_LABEL = { mcq: "multiple choice", short: "short answer", flashcard: "flashcard", spoken: "spoken answer" };

function errorText(e: unknown) {
  if (e instanceof ApiError && e.status === 429) {
    const at = e.retryAfter;
    return e.code === "quota_exhausted" ? `The free AI models are busy — resumes at ${at ? hhmm(at) : "soon"}. You can skip this one.` : e.message;
  }
  return (e as Error).message;
}

function QuestionCard({ item, refs, sections, onDone }: { item: PlayItem; refs?: RefMap; sections?: string[]; onDone: (r: GradeResult | null) => void }) {
  const q = item.question;
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<GradeResult | null>(null);

  async function submit(body: { answer?: string; rating?: string }) {
    setBusy(true);
    setErr(null);
    try {
      setResult(await api<GradeResult>(`/api/quiz/${item.quizId}/grade`, { body: { question_id: q.id, ...body } }));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  // keyboard: 1–4 pick an option, Enter moves on
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("textarea, input")) return;
      if (result && e.key === "Enter") return onDone(result);
      if (!result && q.type === "mcq" && q.options && /^[1-4]$/.test(e.key) && !busy) {
        const o = q.options[Number(e.key) - 1];
        setPicked(o);
        void submit({ answer: o });
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const sectionHref = item.collectionId ? `/research/${item.collectionId}#section-${q.section_index}` : null;
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <span className="rounded-sm border px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-muted-foreground uppercase">{TYPE_LABEL[q.type]}</span>
        <span className="meta" aria-label={`difficulty ${q.difficulty} of 3`}>
          {"●".repeat(q.difficulty)}
          {"○".repeat(3 - q.difficulty)}
        </span>
        {item.title && <span className="meta truncate">· {item.title}</span>}
      </div>
      <h2 className="font-serif text-xl leading-snug text-balance md:text-2xl">{q.prompt}</h2>

      {q.type === "mcq" && q.options && (
        <ol className="grid gap-2">
          {q.options.map((o, i) => {
            const isAnswer = result && o === result.answer;
            const isWrongPick = result && picked === o && !result.correct;
            return (
              <li key={o}>
                <button
                  type="button"
                  disabled={!!result || busy}
                  onClick={() => {
                    setPicked(o);
                    void submit({ answer: o });
                  }}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-md border px-3 py-2.5 text-left font-serif transition-colors enabled:hover:bg-muted",
                    picked === o && !result && "border-cite",
                    isAnswer && "border-ok bg-ok/10",
                    isWrongPick && "border-destructive bg-destructive/10",
                  )}
                >
                  <span className="meta mt-0.5">{i + 1}</span>
                  <span className="flex-1">{o}</span>
                  {isAnswer && <Check className="size-4 text-ok" />}
                  {isWrongPick && <X className="size-4 text-destructive" />}
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {(q.type === "short" || q.type === "spoken") && !result && (
        <div className="space-y-2">
          {q.type === "spoken" && <p className="meta">Answer aloud with the mic, then check the transcript.</p>}
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={q.type === "spoken" ? "Your transcript appears here…" : "Your answer…"} className="font-serif" aria-label="Your answer" />
          <div className="flex items-center justify-between">
            <MicButton label="Answer aloud" onText={(t) => setText((cur) => (cur ? `${cur} ${t}` : t))} />
            <Button disabled={!text.trim() || busy} onClick={() => submit({ answer: text })}>
              {busy ? "Marking…" : "Submit"}
            </Button>
          </div>
        </div>
      )}

      {q.type === "flashcard" && !result && (
        <div className="space-y-3">
          {flipped ? (
            <>
              <div className="rounded-md border bg-muted/40 p-4 font-serif">{q.answer}</div>
              <p className="meta">How well did you know it?</p>
              <div className="grid grid-cols-4 gap-2">
                {(["again", "hard", "good", "easy"] as const).map((r) => (
                  <Button key={r} variant={r === "again" ? "outline" : "secondary"} disabled={busy} onClick={() => submit({ rating: r })} className="capitalize">
                    {r}
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <Button variant="outline" onClick={() => setFlipped(true)}>
              Show answer
            </Button>
          )}
        </div>
      )}

      {err && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-warn/50 bg-warn/10 p-3 text-sm">
          <span>{err}</span>
          <Button size="sm" variant="ghost" onClick={() => onDone(null)}>
            Skip
          </Button>
        </div>
      )}

      {result && (
        <div className={cn("space-y-3 rounded-md border-l-4 p-4", result.correct ? "border-ok bg-ok/5" : "border-destructive bg-destructive/5")} aria-live="polite">
          <p className="flex items-center gap-2 font-medium">
            {result.correct ? <Check className="size-4 text-ok" /> : <X className="size-4 text-destructive" />}
            {result.correct ? "Correct" : q.type === "flashcard" ? "Marked to review" : "Not quite"}
            {q.type !== "mcq" && q.type !== "flashcard" && <span className="meta">score {Math.round(result.score * 100)}%</span>}
          </p>
          {result.feedback && <p className="font-serif text-sm">{result.feedback}</p>}
          {q.type !== "mcq" && q.type !== "flashcard" && (
            <p className="font-serif text-sm">
              <span className="meta mr-1">model answer</span>
              {result.answer}
            </p>
          )}
          {result.explanation && result.explanation !== result.feedback && <p className="font-serif text-sm text-muted-foreground">{result.explanation}</p>}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {sectionHref && (
              <Link href={sectionHref} className="underline-offset-2 hover:underline">
                Read: {sections?.[q.section_index] ?? `section ${q.section_index + 1}`}
              </Link>
            )}
            {result.aliases.map((a) => {
              const r = refs?.[a];
              if (!r) return null;
              return (
                <Link key={a} href={r.paperId ? `/papers/${r.paperId}` : `/documents/${r.documentId}`} className="cite-chip">
                  {r.label}
                </Link>
              );
            })}
            {result.nextDue && <span className="meta ml-auto">back in review {new Date(result.nextDue).toLocaleDateString()}</span>}
          </div>
          <div className="flex justify-end">
            <Button onClick={() => onDone(result)} autoFocus>
              Next <ChevronRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Plays items in rounds of `roundSize`, then shows the round score. */
export function QuizPlayer({ items, refs, sections, roundSize = 10, onFinished }: { items: PlayItem[]; refs?: RefMap; sections?: string[]; roundSize?: number; onFinished?: () => void }) {
  const [round, setRound] = useState(0);
  const [pos, setPos] = useState(0);
  const [results, setResults] = useState<(GradeResult | null)[]>([]);
  const roundItems = items.slice(round * roundSize, round * roundSize + roundSize);
  const rounds = Math.ceil(items.length / roundSize);

  if (!roundItems.length) return <p className="font-serif text-muted-foreground">Nothing to answer.</p>;

  if (pos >= roundItems.length) {
    const answered = results.filter(Boolean) as GradeResult[];
    const right = answered.filter((r) => r.correct).length;
    const missed = roundItems.filter((_, i) => results[i] && !results[i]!.correct);
    return (
      <div className="space-y-5">
        <p className="kicker">
          Round {round + 1} of {rounds}
        </p>
        <p className="font-serif text-3xl">
          {right} / {answered.length} <span className="text-lg text-muted-foreground">correct</span>
        </p>
        {missed.length > 0 && (
          <div className="space-y-1">
            <p className="meta">Missed — these come back in Review:</p>
            <ul className="list-disc space-y-1 pl-5 font-serif text-sm">
              {missed.map((m) => (
                <li key={m.question.id}>{m.question.prompt}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex gap-2">
          {round + 1 < rounds ? (
            <Button
              onClick={() => {
                setRound(round + 1);
                setPos(0);
                setResults([]);
              }}
            >
              Next round <ChevronRight />
            </Button>
          ) : (
            <Button onClick={onFinished}>Done</Button>
          )}
          <Button
            variant="ghost"
            onClick={() => {
              setPos(0);
              setResults([]);
            }}
          >
            <RotateCcw /> Redo round
          </Button>
        </div>
      </div>
    );
  }

  const item = roundItems[pos];
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <p className="meta whitespace-nowrap">
          round {round + 1}/{rounds} · {pos + 1}/{roundItems.length}
        </p>
        <div className="h-1 flex-1 overflow-hidden rounded bg-muted">
          <div className="h-full bg-cite transition-[width]" style={{ width: `${(pos / roundItems.length) * 100}%` }} />
        </div>
      </div>
      <QuestionCard
        key={`${round}-${pos}-${item.question.id}`}
        item={item}
        refs={refs}
        sections={sections}
        onDone={(r) => {
          setResults((prev) => [...prev, r]);
          setPos(pos + 1);
        }}
      />
    </div>
  );
}
