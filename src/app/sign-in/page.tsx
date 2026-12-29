import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSettings } from "@/lib/settings";
import { optionalUserId, supabaseConfigured } from "@/lib/auth/session";
import { SignInForm } from "@/features/auth/sign-in-form";
import { SetupNotice } from "@/components/shell/setup-notice";
import { Logo } from "@/components/shell/logo";
import { ThemeToggle } from "@/components/shell/theme-toggle";

export const metadata: Metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  invite_required: "Paperyth is invite-only for now. That invite code is missing, already used or expired (codes work once and expire). Enter a valid code, or join the waitlist below.",
  suspended: "This account is suspended. Contact the administrator.",
  session: "Your session couldn't be created. Please try again.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (!supabaseConfigured()) return <SetupNotice />;
  const sp = await searchParams;
  if (await optionalUserId()) redirect(sp.next?.startsWith("/") ? sp.next : "/home");
  const settings = await getSettings();
  const error = sp.error ? (ERRORS[sp.error] ?? sp.error) : null;
  return (
    <div className="grid-paper flex min-h-dvh flex-col">
      <header className="flex h-12 items-center justify-between px-4">
        <Logo href="/" />
        <ThemeToggle />
      </header>
      <main id="main" className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-sm rounded-lg border bg-card p-6 shadow-sm">
          <p className="kicker">sign in</p>
          <h1 className="mt-1 font-serif text-2xl">Welcome to Paperyth</h1>
          <p className="mt-1 text-sm text-muted-foreground">Turn a research idea into a cited review of real papers.</p>
          <SignInForm
            next={sp.next ?? "/home"}
            error={error}
            inviteOnly={settings.invite_only}
            passkeys={settings.passkeys_enabled}
            initialInvite={sp.invite ?? ""}
          />
        </div>
      </main>
    </div>
  );
}
