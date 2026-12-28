"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, hhmm } from "@/lib/browser/api";
import { Button } from "@/components/ui/button";

export function GenerateBrief({ paperId }: { paperId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-lg border border-dashed p-6 text-center">
      <p className="font-serif text-muted-foreground">No brief for this paper yet.</p>
      <Button
        className="mt-3"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await api(`/api/papers/${paperId}/note`, { body: {} });
            router.refresh();
          } catch (e) {
            if (e instanceof ApiError && e.code === "quota_exhausted") toast.error(`The free AI models are busy — try again at ${e.retryAfter ? hhmm(e.retryAfter) : "later"}`);
            else toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Sparkles /> {busy ? "Reading the paper…" : "Write the brief"}
      </Button>
    </div>
  );
}
