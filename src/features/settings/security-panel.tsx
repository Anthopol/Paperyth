"use client";

import { useEffect, useState } from "react";
import { Fingerprint, KeyRound, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { useAction } from "@/lib/browser/use-action";
import { confirmDialog } from "@/components/confirm-dialog";
type PasskeyItem = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };
type FactorItem = { id: string; factor_type: string; friendly_name?: string; status: string; created_at: string };

function fmt(d?: string) {
  return d ? new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "—";
}

/** Passkey sign-in management. */
export function PasskeysSection({ enabled }: { enabled: boolean }) {
  const supabase = createClient();
  const [items, setItems] = useState<PasskeyItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    supabase.auth.passkey.list().then(({ data, error }) => {
      if (alive) setItems(error ? [] : ((data ?? []) as PasskeyItem[]));
    });
    return () => {
      alive = false;
    };
  }, [enabled, supabase, version]);

  if (!enabled) return <p className="text-sm text-muted-foreground">Passkey sign-in is switched off by the administrator.</p>;

  async function add() {
    setBusy(true);
    const { error } = await supabase.auth.registerPasskey();
    setBusy(false);
    if (error) toast.error(error.message || "Couldn't add the passkey");
    else {
      toast.success("Passkey added. You can now sign in with your fingerprint, face or device PIN.");
      load();
    }
  }

  async function remove(id: string) {
    if (!(await confirmDialog({ title: "Remove this passkey?", body: "You won't be able to sign in with it any more.", confirmLabel: "Remove", destructive: true }))) return;
    const { error } = await supabase.auth.passkey.delete({ passkeyId: id });
    if (error) toast.error(error.message);
    else load();
  }

  return (
    <div className="space-y-3">
      {items === null ? (
        <p className="meta">loading…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No passkeys yet.</p>
      ) : (
        <ul className="divide-y rounded-md border">
          {items.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              <Fingerprint className="size-4 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{p.friendly_name || "Passkey"}</p>
                <p className="meta">added {fmt(p.created_at)} · last used {fmt(p.last_used_at)}</p>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label="Remove passkey" onClick={() => remove(p.id)}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" onClick={add} disabled={busy}>
        <Fingerprint /> {busy ? "Waiting for your device…" : "Add a passkey"}
      </Button>
    </div>
  );
}

/** Two-factor: authenticator app (TOTP) and passkey as second factor (WebAuthn MFA). */
export function MfaSection({ onChange, compact }: { onChange?: (factors: FactorItem[]) => void; compact?: boolean }) {
  const supabase = createClient();
  const [factors, setFactors] = useState<FactorItem[] | null>(null);
  const [totp, setTotp] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);

  useEffect(() => {
    let alive = true;
    supabase.auth.mfa.listFactors().then(({ data }) => {
      if (!alive) return;
      const all = ((data?.all ?? []) as FactorItem[]).filter((f) => f.status === "verified");
      setFactors(all);
      onChange?.(all);
    });
    return () => {
      alive = false;
    };
  }, [supabase, onChange, version]);

  async function startTotp() {
    setBusy(true);
    // Clean up abandoned unverified TOTP factors first.
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of (data?.all ?? []) as FactorItem[]) {
      if (f.status !== "verified" && f.factor_type === "totp") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data: en, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `Authenticator ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error || !en) return toast.error(error?.message ?? "Couldn't start enrolment");
    setTotp({ id: en.id, qr: en.totp.qr_code, secret: en.totp.secret });
  }

  async function verifyTotp(e: React.FormEvent) {
    e.preventDefault();
    if (!totp) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code: code.replace(/\s/g, "") });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Authenticator app added.");
    setTotp(null);
    setCode("");
    load();
  }
  const verifyTotpAction = useAction(verifyTotp);

  async function addWebauthn() {
    setBusy(true);
    const { error } = await supabase.auth.mfa.webauthn.register({ friendlyName: `Passkey ${new Date().toISOString().slice(0, 10)}` });
    setBusy(false);
    if (error) return toast.error(error.message || "Couldn't add the passkey factor");
    toast.success("Passkey added as a second factor.");
    load();
  }

  async function remove(id: string) {
    if (!(await confirmDialog({ title: "Remove this second factor?", body: "Only do this for a device you no longer use.", confirmLabel: "Remove", destructive: true }))) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    if (error) toast.error(error.message);
    else load();
  }

  const has = (t: string) => factors?.some((f) => f.factor_type === t);

  return (
    <div className="space-y-3">
      {factors && factors.length > 0 && (
        <ul className="divide-y rounded-md border">
          {factors.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2">
              {f.factor_type === "totp" ? <Smartphone className="size-4 text-muted-foreground" /> : <KeyRound className="size-4 text-muted-foreground" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{f.friendly_name || f.factor_type}</p>
                <p className="meta">
                  {f.factor_type === "totp" ? "authenticator app" : "passkey (2nd factor)"} · added {fmt(f.created_at)}
                </p>
              </div>
              {!compact && (
                <Button variant="ghost" size="icon-sm" aria-label="Remove factor" onClick={() => remove(f.id)}>
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {totp ? (
        <form onSubmit={verifyTotpAction.onSubmit} className="space-y-3 rounded-md border p-3">
          <p className="text-sm">Scan this with Google Authenticator, 1Password, Authy or similar, then enter the 6-digit code.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={totp.qr} alt="Authenticator QR code" className="size-44 rounded bg-white p-2" />
          <p className="meta break-all">secret: {totp.secret}</p>
          <div className="flex gap-2">
            <Input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" className="max-w-36 font-mono tracking-widest" />
            <Button type="submit" pending={verifyTotpAction.pending} disabled={busy || code.length < 6}>
              Verify
            </Button>
            <Button type="button" variant="ghost" onClick={() => setTotp(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {!has("webauthn") && (
            <Button variant="outline" onClick={addWebauthn} disabled={busy}>
              <KeyRound /> Add passkey as 2nd factor
            </Button>
          )}
          <Button variant="outline" onClick={startTotp} disabled={busy}>
            <Smartphone /> {has("totp") ? "Add another authenticator" : "Add authenticator app"}
          </Button>
        </div>
      )}
    </div>
  );
}
