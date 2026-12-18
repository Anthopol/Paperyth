import type { Metadata } from "next";
import { WifiOff } from "lucide-react";
import { Logo } from "@/components/shell/logo";
import { OfflineRetry } from "@/components/shell/offline-retry";

export const metadata: Metadata = { title: "Offline" };

/** Shown by the service worker when a page isn't cached and there's no connection. */
export default function OfflinePage() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6">
      <Logo href="/library" />
      <WifiOff className="size-8 text-muted-foreground" aria-hidden />
      <h1 className="font-serif text-3xl">You&apos;re offline</h1>
      <p className="text-muted-foreground">
        Syntheses and recordings you&apos;ve already opened on this device are still readable: open them from your library. New research, quizzes and
        anything that needs AI will wait until you&apos;re back online.
      </p>
      <OfflineRetry />
    </main>
  );
}
