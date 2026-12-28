"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, RefreshCw, Sparkles, TriangleAlert } from "lucide-react";
import { api, ApiError, hhmm } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QuizPlayer } from "./quiz-player";
import type { PlayItem, Question, RefMap } from "./types";

import { confirmDialog } from "@/components/confirm-dialog";
type QuizData = {
  quiz: { id: string; created_at: string; questions: Question[]; complete: boolean } | null;
  last?: Record<string, boolean | null>;
  references: RefMap;
  sections: string[];
  title: string;
};

/** Unanswered first, then missed, then the rest (shuffled within each group). */
function order(qs: Question[], last: Record<string, boolean | null> = {}) {
  const shuffle = <T,>(a: T[]) => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x);
  return [...shuffle(qs.filter((q) => !(q.id in last))), ...shuffle(qs.filter((q) => last[q.id] === false)), ...shuffle(qs.filter((q) => last[q.id] === true))];
}

export function QuizWorkspace({ collectionId }: { collectionId: string }) {
  const [data, setData] = useState<QuizData | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [session, setSession] = useState(0);

  useEffect(() => {
    let live = true;
    api<QuizData>(`/api/research/${collectionId}/quiz`)
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [collectionId, reload]);

  const items: PlayItem[] = useMemo(
    () => (data?.quiz ? order(data.quiz.questions, data.last).map((question) => ({ quizId: data.quiz!.id, question, collectionId })) : []),
    // a new session reshuffles
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, collectionId, session],
  );

  async function generate(fresh: boolean) {
    setError(null);
    setWriting("Writing questions…");
    try {
      let r = await api<{ quizId: string; complete: boolean; count: number }>(`/api/research/${collectionId}/quiz`, { body: fresh ? { fresh: true } : {} });
      while (!r.complete) {
        setWriting(`Writing questions… ${r.count} so far`);
        r = await api(`/api/research/${collectionId}/quiz`, { body: { quizId: r.quizId } });
      }
      setReload((x) => x + 1);
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        setError(e.code === "quota_exhausted" ? `The free AI models are busy — resumes at ${e.retryAfter ? hhmm(e.retryAfter) : "soon"}.` : e.message);
      } else setError((e as Error).message);
    } finally {
      setWriting(null);
    }
  }

  const answered = data?.last ? Object.keys(data.last).length : 0;
  const missed = data?.last ? Object.values(data.last).filter((v) => v === false).length : 0;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 md:px-8 md:py-10">
      <Link href={`/research/${collectionId}`} className="meta inline-flex items-center gap-1 hover:text-foreground">
        <ArrowLeft className="size-3" /> back to the synthesis
      </Link>
      <header className="space-y-1 border-b pb-4">
        <p className="kicker">Quiz</p>
        {data ? <h1 className="font-serif text-2xl leading-tight md:text-3xl">{data.title}</h1> : <Skeleton className="h-8 w-3/4" />}
        {data?.quiz && (
          <p className="meta">
            {data.quiz.questions.length} questions · {answered} answered · {missed} missed
          </p>
        )}
      </header>

      {error && (
        <div className="flex items-start gap-2 rounded-md border border-warn/50 bg-warn/10 p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 text-warn" />
          <span>{error}</span>
        </div>
      )}

      {!data && !error && <Skeleton className="h-48 w-full" />}

      {writing && (
        <p className="flex items-center gap-2 font-serif text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> {writing}
        </p>
      )}

      {data && !writing && (!data.quiz || !data.quiz.complete) && (
        <div className="space-y-3 rounded-lg border border-dashed p-6 text-center">
          <p className="font-serif">{data.quiz ? "The question bank isn't finished yet." : "Test yourself on this synthesis: about 24 questions, mostly multiple choice, plus short answers, flashcards and spoken answers."}</p>
          <Button onClick={() => generate(false)}>
            <Sparkles /> {data.quiz ? "Finish the questions" : "Write my quiz"}
          </Button>
        </div>
      )}

      {data?.quiz?.complete && !writing && (
        <>
          <QuizPlayer key={session} items={items} refs={data.references} sections={data.sections} onFinished={() => setReload((x) => x + 1)} />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            <Button variant="ghost" size="sm" onClick={() => setSession((s) => s + 1)}>
              <RefreshCw /> Restart
            </Button>
            <Button variant="ghost" size="sm" onClick={async () => (await confirmDialog({ title: "Write a new set of questions?", body: "This uses one of today's quiz generations.", confirmLabel: "Write new questions" })) && generate(true)}>
              <Sparkles /> New questions
            </Button>
            <Link href="/review" className="meta ml-auto self-center hover:text-foreground">
              go to Review →
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
