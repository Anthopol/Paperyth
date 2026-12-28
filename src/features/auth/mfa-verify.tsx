"use client";

import { useEffect, useState } from "react";
import { KeyRound, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useAction } from "@/lib/browser/use-action";
type Factor = { id: string; factor_type: string; status: string; friendly_name?: string };

/**
 * Second-factor check. Passkey button first; "use authenticator app" link second.
 * Extra fallbacks (email code, recovery code) are passed in by the admin verify screen.
 */
export function MfaVerify({ onVerified, children }: { onVerified: () => void; children?: React.ReactNode }) {
  const supabase = createClient();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [mode, setMode] = useState<"passkey" | "totp">("passkey");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabase.auth.mfa.listFactors().then(({ data }) => {
      const verified = ((data?.all ?? []) as Factor[]).filter((f) => f.status === "verified");
      setFactors(verified);
      if (!verified.some((f) => f.factor_type === "webauthn")) setMode("totp");
    });
  }, [supabase]);

  const webauthn = factors?.find((f) => f.factor_type === "webauthn");
  const totp = factors?.find((f) => f.factor_type === "totp");

  async function passkey() {
    if (!webauthn) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.webauthn.authenticate({ factorId: webauthn.id });
    setBusy(false);
    if (error) return toast.error(error.message || "Passkey check failed");
    await supabase.auth.refreshSession();
    onVerified();
  }

  async function verifyTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!totp) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: code.replace(/\s/g, "") });
    setBusy(false);
    if (error) return toast.error(error.message);
    await supabase.auth.refreshSession();
    onVerified();
  }
  const verifyTotpAction = useAction(verifyTotp);

  if (factors === null) return <p className="meta">loading…</p>;

  return (
    <div className="space-y-4">
      {mode === "passkey" && webauthn ? (
        <>
          <Button className="w-full" onClick={passkey} disabled={busy}>
            <KeyRound /> {busy ? "Waiting for your device…" : "Verify with passkey"}
          </Button>
          {totp && (
            <button className="meta underline underline-offset-2" onClick={() => setMode("totp")}>
              Use authenticator app instead
            </button>
          )}
        </>
      ) : totp ? (
        <form onSubmit={verifyTotpAction.onSubmit} className="space-y-2">
          <label className="text-sm" htmlFor="totp">
            <Smartphone className="mr-1 inline size-4" /> 6-digit code from your authenticator app
          </label>
          <Input id="totp" autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} className="font-mono tracking-widest" />
          <Button type="submit" pending={verifyTotpAction.pending} className="w-full" disabled={busy || code.length < 6}>
            Verify
          </Button>
          {webauthn && (
            <button type="button" className="meta underline underline-offset-2" onClick={() => setMode("passkey")}>
              Use passkey instead
            </button>
          )}
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">No second factor is set up on this account.</p>
      )}
      {children}
    </div>
  );
}
