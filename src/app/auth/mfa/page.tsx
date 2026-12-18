"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MfaVerify } from "@/features/auth/mfa-verify";
import { Logo } from "@/components/shell/logo";

function Inner() {
  const router = useRouter();
  const next = useSearchParams().get("next") ?? "/research/new";
  return (
    <MfaVerify
      onVerified={() => {
        router.replace(next.startsWith("/") ? next : "/research/new");
        router.refresh();
      }}
    />
  );
}

export default function MfaPage() {
  return (
    <div className="grid-paper flex min-h-dvh flex-col">
      <header className="flex h-12 items-center px-4">
        <Logo href="/" />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-lg border bg-card p-6">
          <p className="kicker">second check</p>
          <h1 className="mt-1 mb-5 font-serif text-2xl">Verify it&apos;s you</h1>
          <Suspense>
            <Inner />
          </Suspense>
          <form action="/auth/signout" method="post" className="mt-6 border-t pt-3">
            <button className="meta underline underline-offset-2">Sign out</button>
          </form>
        </div>
      </main>
    </div>
  );
}
