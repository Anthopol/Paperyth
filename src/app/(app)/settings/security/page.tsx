import type { Metadata } from "next";
import { getSetting } from "@/lib/settings";
import { MfaSection, PasskeysSection } from "@/features/settings/security-panel";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const passkeys = await getSetting("passkeys_enabled");
  return (
    <div className="space-y-10">
      <section>
        <h2 className="font-serif text-xl">Passkeys</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">
          Sign in with your fingerprint, Face ID or Windows Hello. Google and email links keep working as fallbacks.
        </p>
        <PasskeysSection enabled={passkeys} />
      </section>
      <section>
        <h2 className="font-serif text-xl">Two-factor authentication</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">Optional. Adds a second check after you sign in.</p>
        <MfaSection />
      </section>
    </div>
  );
}
