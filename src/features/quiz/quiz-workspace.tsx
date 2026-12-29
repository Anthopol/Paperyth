"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Play, RefreshCw, Sparkles, TriangleAlert } from "lucide-react";
import { api, ApiError } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { QuizPlayer } from "./quiz-player";
import type { PlayItem, Question, RefMap } from "./types";

import { confirmDialog } from "@/components/confirm-dialog";
type GenResult = {
  quizId: string;
  complete: boolean;
  count: number;
  parts?: number;
  done?: number;
};
/** Automatic retries while the free models are busy, before handing back to the user. */
const AUTO_RETRIES = 8;
const isBusy = (e: unknown) =>
  e instanceof ApiError && e.status === 429 && e.code === "quota_exhausted";

type QuizData = {
  quiz: { id: string; created_at: string; questions: Question[]; complete: boolean } | null;
  last?: Record<string, boolean | null>;
  references: RefMap;
  sections: string[];
  title: string;
};

/** Unanswered first, then missed, then the rest (shuffled within each group). */
function order(qs: Question[], last: Record<string, boolean | null> = {}) {
  const shuffle = <T,>(a: T[]) =>
    a
      .map((x) => [Math.random(), x] as const)
      .sort((p, q) => p[0] - q[0])
      .map(([, x]) => x);
  return [
    ...shuffle(qs.filter((q) => !(q.id in last))),
    ...shuffle(qs.filter((q) => last[q.id] === false)),
    ...shuffle(qs.filter((q) => last[q.id] === true)),
  ];
}

export function QuizWorkspace({ collectionId }: { collectionId: string }) {
  const [data, setData] = useState<QuizData | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  // While the AI is busy: seconds until the next automatic try (null = not waiting).
  const [waitLeft, setWaitLeft] = useState<number | null>(null);
  const [playPartial, setPlayPartial] = useState(false);
  const wake = useRef<(() => void) | null>(null);
  const stopped = useRef(false);

  /** Waits `ms`, counting down on screen; "Try now" or "Stop" end it early. */
  function pause(ms: number) {
    return new Promise<void>((resolve) => {
      const end = Date.now() + ms;
      const tick = setInterval(
        () => setWaitLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))),
        250,
      );
      const done = () => {
        clearInterval(tick);
        clearTimeout(timer);
        wake.current = null;
        setWaitLeft(null);
        resolve();
      };
      const timer = setTimeout(done, ms);
      wake.current = done;
      setWaitLeft(Math.ceil(ms / 1000));
    });
  }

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
    () =>
      data?.quiz
        ? order(data.quiz.questions, data.last).map((question) => ({
            quizId: data.quiz!.id,
            question,
            collectionId,
          }))
        : [],
    // a new session reshuffles
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, collectionId, session],
  );

  /**
   * Writes the bank part by part (about 6 questions per AI call). When the free
   * models are busy it waits and tries again by itself, showing a countdown, and
   * keeps what's already written. Nothing is counted twice: only the first call
   * of a new bank uses a quiz generation.
   */
  async function generate(fresh: boolean) {
    setError(null);
    setPlayPartial(false);
    stopped.current = false;
    setWriting("Writing questions…");
    let body: Record<string, unknown> = fresh ? { fresh: true } : {};
    let quizId: string | null = null;
    let tries = 0;
    try {
      for (;;) {
        try {
          const r: GenResult = await api(`/api/research/${collectionId}/quiz`, { body });
          quizId = r.quizId;
          tries = 0;
          if (r.complete) break;
          setWriting(
            `Writing questions… ${r.count} ready${r.parts ? ` · part ${(r.done ?? 0) + 1} of ${r.parts}` : ""}`,
          );
          body = { quizId: r.quizId };
        } catch (e) {
          if (!isBusy(e) || tries >= AUTO_RETRIES || stopped.current) throw e;
          tries++;
          // A new bank may already exist even if its first part failed: continue it, never start another.
          body = quizId ? { quizId } : {};
          const hint =
            e instanceof ApiError && e.retryAfter
              ? new Date(e.retryAfter).getTime() - Date.now()
              : 0;
          const ms = Math.min(
            60_000,
            Math.max(hint, tries <= 2 ? 5_000 : tries <= 5 ? 15_000 : 30_000),
          );
          setWriting("The free AI models are busy right now — trying again by itself");
          await pause(ms);
          if (stopped.current) throw e;
          setWriting("Writing questions…");
        }
      }
    } catch (e) {
      if (isBusy(e)) {
        setError(
          stopped.current
            ? "Stopped. The questions written so far are saved; continue whenever you like."
            : "The free AI models are still busy. The questions written so far are saved — start with them, or continue in a few minutes.",
        );
      } else setError((e as Error).message);
    } finally {
      setWriting(null);
      setWaitLeft(null);
      setReload((x) => x + 1);
    }
  }

  const answered = data?.last ? Object.keys(data.last).length : 0;
  const missed = data?.last ? Object.values(data.last).filter((v) => v === false).length : 0;

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 md:px-8 md:py-10">
      <Link
        href={`/research/${collectionId}`}
        className="meta hover:text-foreground inline-flex items-center gap-1"
      >
        <ArrowLeft className="size-3" /> back to the synthesis
      </Link>
      <header className="space-y-1 border-b pb-4">
        <p className="kicker">Quiz</p>
        {data ? (
          <h1 className="font-serif text-2xl leading-tight md:text-3xl">{data.title}</h1>
        ) : (
          <Skeleton className="h-8 w-3/4" />
        )}
        {data?.quiz && (
          <p className="meta">
            {data.quiz.questions.length} questions · {answered} answered · {missed} missed
          </p>
        )}
      </header>

      {error && (
        <div className="border-warn/50 bg-warn/10 flex items-start gap-2 rounded-md border p-3 text-sm">
          <TriangleAlert className="text-warn mt-0.5 size-4" />
          <span>{error}</span>
        </div>
      )}

      {!data && !error && <Skeleton className="h-48 w-full" />}

      {writing && (
        <div className="space-y-2 rounded-md border p-4" aria-live="polite">
          <p className="text-muted-foreground flex items-center gap-2 font-serif">
            <Loader2 className="size-4 animate-spin" /> {writing}
            {waitLeft !== null && <span className="meta">· {waitLeft} s</span>}
          </p>
          {waitLeft !== null && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => wake.current?.()}>
                Try now
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  stopped.current = true;
                  wake.current?.();
                }}
              >
                Stop
              </Button>
            </div>
          )}
        </div>
      )}

      {data && !writing && !playPartial && (!data.quiz || !data.quiz.complete) && (
        <div className="space-y-3 rounded-lg border border-dashed p-6 text-center">
          <p className="font-serif">
            {data.quiz
              ? `${data.quiz.questions.length} questions are ready; the rest aren't written yet.`
              : "Test yourself on this synthesis: about 24 questions, mostly multiple choice, plus short answers, flashcards and spoken answers."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => generate(false)}>
              <Sparkles /> {data.quiz ? "Continue writing questions" : "Write my quiz"}
            </Button>
            {data.quiz && data.quiz.questions.length > 0 && (
              <Button variant="outline" onClick={() => setPlayPartial(true)}>
                <Play /> Start with the {data.quiz.questions.length} ready
              </Button>
            )}
          </div>
        </div>
      )}

      {data?.quiz && (data.quiz.complete || playPartial) && !writing && (
        <>
          <QuizPlayer
            key={session}
            items={items}
            refs={data.references}
            sections={data.sections}
            onFinished={() => setReload((x) => x + 1)}
          />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {!data.quiz.complete && (
              <Button size="sm" onClick={() => generate(false)}>
                <Sparkles /> Write the remaining questions
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => setSession((s) => s + 1)}>
              <RefreshCw /> Restart
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () =>
                (await confirmDialog({
                  title: "Write a new set of questions?",
                  body: "This uses one of today's quiz generations.",
                  confirmLabel: "Write new questions",
                })) && generate(true)
              }
            >
              <Sparkles /> New questions
            </Button>
            <Link href="/review" className="meta hover:text-foreground ml-auto self-center">
              go to Review →
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
