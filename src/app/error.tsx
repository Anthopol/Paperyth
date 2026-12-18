"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main id="main" className="mx-auto flex min-h-[60dvh] max-w-md flex-col justify-center gap-4 px-6">
      <p className="kicker">error</p>
      <h1 className="font-serif text-3xl">Something broke</h1>
      <p className="text-muted-foreground">Your work is saved. Try again; if it keeps happening, reload the page.</p>
      {error.digest && <p className="meta">ref {error.digest}</p>}
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <Link href="/library" className={buttonVariants({ variant: "outline" })}>
          Library
        </Link>
      </div>
    </main>
  );
}
