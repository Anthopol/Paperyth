"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PencilLine, Settings2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shown only to the author when they open their own public page: a way back to the editor. */
export function OwnerBar({ slug }: { slug: string }) {
  const [mine, setMine] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/public/${slug}/owner`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : { mine: false }))
      .then(
        (r: { mine: boolean; collectionId?: string }) =>
          live && r.mine && r.collectionId && setMine(r.collectionId),
      )
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug]);
  if (!mine) return null;
  return (
    <div className="border-cite/30 bg-cite/5 border-b">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2">
        <p className="meta text-foreground">
          This is your published synthesis. Only you see this bar.
        </p>
        <div className="ml-auto flex gap-2">
          <Link href={`/research/${mine}`} className={cn(buttonVariants({ size: "sm" }))}>
            <PencilLine /> Open in editor
          </Link>
          <Link
            href={`/research/${mine}?share=1`}
            className={cn(buttonVariants({ size: "sm", variant: "outline" }))}
          >
            <Settings2 /> Sharing settings
          </Link>
        </div>
      </div>
    </div>
  );
}
