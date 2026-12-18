"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/browser/api";
import { MfaVerify } from "@/features/auth/mfa-verify";
import { MfaSection } from "@/features/settings/security-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/shell/logo";

/**
 * Admin second check. Passkey first, authenticator app link, then the extras:
 * a recovery code always, "email me a code" only when the fallback is on.
 * Admins with no factor yet get the first two wizard steps here.
 */
export function AdminVerify({ hasFactors, emailFallback }: { hasFactors: boolean; emailFallback: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"mfa" | "email" | "recovery">("mfa");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const done = () => router.refresh();

  async function sendCode() {
    setBusy(true);
    try {
      await api("/api/admin/step-up/email", { body: {} });
      setSent(true);
      toast.success("Code sent. Check your inbox.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function verify(method: "email" | "recovery") {
    setBusy(true);
    try {
      await api("/api/admin/step-up/verify", { body: { method, code } });
      done();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid-paper flex min-h-dvh flex-col">
      <header className="flex h-12 items-center px-4">
        <Logo href="/research/new" />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md space-y-5 rounded-lg border bg-card p-6">
          <div>
            <p className="kicker flex items-center gap-1.5">
              <ShieldCheck className="size-3.5" /> admin · second check
            </p>
            <h1 className="mt-1 font-serif text-2xl">{hasFactors ? "Verify it's you" : "Secure your admin account"}</h1>
          </div>

          {!hasFactors ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Admin needs two-factor. Step 1: add a passkey (fingerprint, Face ID, Windows Hello). Step 2: add an authenticator app as a backup. Then you&apos;ll save recovery codes.</p>
              <MfaSection compact onChange={(f) => f.length && toast.success("Factor added. Now verify with it.")} />
              <Button variant="outline" className="w-full" onClick={() => window.location.reload()}>
                I&apos;ve added a factor — continue
              </Button>
            </div>
          ) : mode === "mfa" ? (
            <MfaVerify onVerified={done}>
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-3">
                <button type="button" className="meta underline underline-offset-2" onClick={() => (setMode("recovery"), setCode(""))}>
                  use a recovery code
                </button>
                {emailFallback && (
                  <button type="button" className="meta underline underline-offset-2" onClick={() => (setMode("email"), setCode(""))}>
                    email me a code
                  </button>
                )}
              </div>
            </MfaVerify>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void verify(mode === "email" ? "email" : "recovery");
              }}
            >
              {mode === "email" && !sent ? (
                <Button type="button" className="w-full" onClick={sendCode} disabled={busy}>
                  <Mail /> Email me a 6-digit code
                </Button>
              ) : (
                <>
                  <label className="text-sm" htmlFor="sc">
                    {mode === "email" ? "6-digit code from the email (valid 10 minutes)" : "One of your recovery codes"}
                  </label>
                  <Input id="sc" autoFocus value={code} onChange={(e) => setCode(e.target.value)} className="font-mono tracking-widest" autoComplete="one-time-code" placeholder={mode === "email" ? "123456" : "ABCDE-FGHJK"} />
                  <Button type="submit" className="w-full" disabled={busy || code.trim().length < 6}>
                    Verify
                  </Button>
                  <p className="meta">This gives 15 minutes of admin access on this device and is recorded in the audit log.</p>
                </>
              )}
              <button type="button" className="meta underline underline-offset-2" onClick={() => setMode("mfa")}>
                back to passkey / authenticator
              </button>
            </form>
          )}
          <form action="/auth/signout" method="post" className="border-t pt-3">
            <button className="meta underline underline-offset-2">Sign out</button>
          </form>
        </div>
      </main>
    </div>
  );
}
