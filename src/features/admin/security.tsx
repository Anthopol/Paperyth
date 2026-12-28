"use client";

import { useState } from "react";
import { Copy, Download, KeyRound, Smartphone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MfaSection } from "@/features/settings/security-panel";
import { AdminPage, Section, when } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

import { confirmDialog } from "@/components/confirm-dialog";
type D = {
  aal: string | null;
  via: string | null;
  factors: { id: string; type: string; name: string | null; created_at: string | null }[];
  recoveryCodes: { total: number; remaining: number };
  emailFallback: boolean;
};

function Step({ n, done, title }: { n: number; done?: boolean; title: string }) {
  return (
    <p className="flex items-center gap-2 font-medium">
      <span className={`inline-flex size-6 items-center justify-center rounded-full border font-mono text-xs ${done ? "border-ok bg-ok/10 text-ok" : ""}`}>{done ? "✓" : n}</span>
      {title}
    </p>
  );
}

/** Setup wizard: 1. passkey, 2. authenticator app as backup, 3. recovery codes (shown once). */
export function Security() {
  const { data, error, reload } = useAdmin<D>("/api/admin/security");
  const [codes, setCodes] = useState<string[] | null>(null);
  const hasPasskey = data?.factors.some((f) => f.type === "webauthn");
  const hasTotp = data?.factors.some((f) => f.type === "totp");

  async function generate() {
    if (data?.recoveryCodes.total && !(await confirmDialog({ title: "Make new recovery codes?", body: "The old ones stop working.", confirmLabel: "Make new codes", destructive: true }))) return;
    const r = await adminCall<{ codes: string[] }>("/api/admin/recovery-codes", "POST", {});
    if (r) {
      setCodes(r.codes);
      reload();
    }
  }
  function download(list: string[]) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`Paperyth admin recovery codes\n${new Date().toISOString()}\n\n${list.join("\n")}\n`], { type: "text/plain" }));
    a.download = "paperyth-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function removeFactor(id: string) {
    if (!(await confirmDialog({ title: "Remove this sign-in factor?", body: "Only do this for a device you've lost.", confirmLabel: "Remove", destructive: true }))) return;
    if (await adminCall(`/api/admin/security/factors/${id}`, "DELETE", undefined, "Removed")) reload();
  }

  return (
    <AdminPage title="Admin security" kicker="second factor">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="meta">loading…</p>}
      {data && (
        <div className="max-w-2xl space-y-6">
          <p className="meta">
            this session: {data.via === "aal2" ? "two-factor verified" : "temporary step-up (15 min)"} · email-code fallback {data.emailFallback ? "on" : "off"}
          </p>
          <Section title="three steps">
            <div className="space-y-5 rounded-lg border p-4">
              <div className="space-y-2">
                <Step n={1} done={hasPasskey} title="Passkey (fingerprint, Face ID, Windows Hello)" />
                <Step n={2} done={hasTotp} title="Authenticator app as a backup" />
                <MfaSection compact onChange={() => reload()} />
              </div>
              <div className="space-y-2">
                <Step n={3} done={data.recoveryCodes.remaining > 0} title="Recovery codes" />
                <p className="text-sm text-muted-foreground">
                  {data.recoveryCodes.total ? `${data.recoveryCodes.remaining} of ${data.recoveryCodes.total} unused.` : "None yet."} Each code works once and gives 15 minutes of admin access if you lose your devices.
                </p>
                <Button size="sm" variant="outline" onClick={generate}>
                  {data.recoveryCodes.total ? "Make new codes" : "Create recovery codes"}
                </Button>
                {codes && (
                  <div className="space-y-2 rounded-md border border-warn/50 bg-warn/5 p-3">
                    <p className="text-sm font-medium">Save these now. They won&apos;t be shown again.</p>
                    <ol className="grid grid-cols-2 gap-1 font-mono text-sm">
                      {codes.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ol>
                    <div className="flex gap-2">
                      <Button size="xs" variant="outline" onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => toast.success("Copied"))}>
                        <Copy /> Copy
                      </Button>
                      <Button size="xs" variant="outline" onClick={() => download(codes)}>
                        <Download /> Download
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </Section>
          <Section title="lost a device?">
            <p className="text-sm text-muted-foreground">Remove a factor you no longer have. This also works during a recovery-code step-up.</p>
            {data.factors.length ? (
              <ul className="divide-y rounded-md border">
                {data.factors.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    {f.type === "totp" ? <Smartphone className="size-4" /> : <KeyRound className="size-4" />}
                    <span className="flex-1">
                      {f.name ?? f.type} <span className="meta">· added {when(f.created_at)}</span>
                    </span>
                    <Button size="icon-xs" variant="ghost" aria-label="Remove factor" onClick={() => removeFactor(f.id)}>
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="meta">no verified factors</p>
            )}
          </Section>
        </div>
      )}
    </AdminPage>
  );
}
