"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { api } from "@/lib/browser/api";
import { Skeleton } from "@/components/ui/skeleton";
import { QuizPlayer } from "./quiz-player";
import type { PlayItem, Question } from "./types";

type ReviewData = {
  items: { quiz_id: string; title: string; collection_id: string | null; question: Question }[];
  upcoming: number;
};

/** Spaced-repetition queue: missed questions from every quiz, when they're due. */
export function ReviewWorkspace() {
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let live = true;
    api<ReviewData>("/api/review")
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [reload]);

  const items: PlayItem[] = (data?.items ?? []).map((i) => ({
    quizId: i.quiz_id,
    question: i.question,
    collectionId: i.collection_id,
    title: i.title,
  }));
  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-6 md:px-8 md:py-10">
      <header className="space-y-1 border-b pb-4">
        <p className="kicker">Review</p>
        <h1 className="font-serif text-2xl md:text-3xl">Due today</h1>
        {data && (
          <p className="meta">
            {data.items.length} due · {data.upcoming} more this week
          </p>
        )}
      </header>
      {error && <p className="text-destructive text-sm">{error}</p>}
      {!data && !error && <Skeleton className="h-48 w-full" />}
      {data && !items.length && (
        <div className="space-y-2 rounded-lg border border-dashed p-8 text-center">
          <CalendarCheck className="text-ok mx-auto size-6" />
          <p className="font-serif">
            Nothing due. Questions you miss in a quiz come back here on later days.
          </p>
          <Link href="/library" className="meta underline">
            open your library
          </Link>
        </div>
      )}
      {items.length > 0 && (
        <QuizPlayer key={reload} items={items} onFinished={() => setReload((r) => r + 1)} />
      )}
    </div>
  );
}
