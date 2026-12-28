"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Fingerprint, Mail } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

import { useAction } from "@/lib/browser/use-action";
const INVITE_COOKIE = "paperyth_invite";

function rememberInvite(code: string) {
  const v = code.trim().toUpperCase();
  document.cookie = v
    ? `${INVITE_COOKIE}=${encodeURIComponent(v)}; path=/; max-age=3600; samesite=lax`
    : `${INVITE_COOKIE}=; path=/; max-age=0`;
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z" />
    </svg>
  );
}

export function SignInForm(props: { next: string; error: string | null; inviteOnly: boolean; passkeys: boolean; initialInvite: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState(props.initialInvite);
  const [busy, setBusy] = useState<null | "google" | "email" | "passkey">(null);
  const [sent, setSent] = useState(false);
  const [waitlist, setWaitlist] = useState(false);
  const supabase = createClient();
  const callback = () => `${window.location.origin}/auth/callback?next=${encodeURIComponent(props.next)}`;

  async function google() {
    setBusy("google");
    rememberInvite(invite);
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: callback() } });
    if (error) {
      toast.error(error.message);
      setBusy(null);
    }
  }

  async function magic(e: React.FormEvent) {
    e.preventDefault();
    if (!email) return;
    setBusy("email");
    rememberInvite(invite);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callback() } });
    setBusy(null);
    if (error) toast.error(error.message);
    else setSent(true);
  }
  const magicAction = useAction(magic);

  async function passkey() {
    setBusy("passkey");
    rememberInvite(invite);
    const { error } = await supabase.auth.signInWithPasskey();
    if (error) {
      setBusy(null);
      toast.error(error.message || "Passkey sign-in failed");
      return;
    }
    const res = await fetch("/api/auth/onboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ inviteCode: invite || undefined }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      router.replace(`/sign-in?error=${body.error ?? "session"}`);
      setBusy(null);
      return;
    }
    router.replace(props.next);
    router.refresh();
  }

  async function joinWaitlist(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/waitlist", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (res.ok) toast.success("You're on the waitlist. We'll email you an invite.");
    else toast.error("Couldn't join the waitlist. Check the email address.");
  }
  const joinWaitlistAction = useAction(joinWaitlist);

  if (sent) {
    return (
      <div className="mt-6 space-y-2">
        <p className="font-serif text-lg">Check your inbox.</p>
        <p className="text-sm text-muted-foreground">
          We sent a sign-in link to <span className="font-mono">{email}</span>. It works once and expires soon.
        </p>
        <Button variant="link" className="px-0" onClick={() => setSent(false)}>
          Use a different method
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      {props.error && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-sm text-destructive">
          {props.error}
        </p>
      )}

      {props.inviteOnly && (
        <div className="space-y-1.5">
          <Label htmlFor="invite" className="kicker">
            invite code <span className="normal-case">(new accounts)</span>
          </Label>
          <Input id="invite" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="e.g. K7Q2-MX9P" className="font-mono uppercase" autoComplete="off" />
        </div>
      )}

      <Button className="w-full" variant="outline" onClick={google} disabled={busy !== null}>
        <GoogleMark /> Continue with Google
      </Button>
      {props.passkeys && (
        <Button className="w-full" variant="outline" onClick={passkey} disabled={busy !== null}>
          <Fingerprint /> Sign in with a passkey
        </Button>
      )}

      <div className="flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="meta">or email</span>
        <Separator className="flex-1" />
      </div>

      <form onSubmit={magicAction.onSubmit} className="space-y-2">
        <Label htmlFor="email" className="sr-only">
          Email
        </Label>
        <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="username webauthn" />
        <Button type="submit" pending={magicAction.pending} className="w-full" disabled={busy !== null}>
          <Mail /> {busy === "email" ? "Sending…" : "Email me a sign-in link"}
        </Button>
      </form>

      {props.inviteOnly && (
        <div className="border-t pt-3">
          {!waitlist ? (
            <button className="meta underline underline-offset-2" onClick={() => setWaitlist(true)}>
              No invite? Join the waitlist
            </button>
          ) : (
            <form onSubmit={joinWaitlistAction.onSubmit} className="flex gap-2">
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
              <Button type="submit" pending={joinWaitlistAction.pending} variant="secondary">
                Join
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
