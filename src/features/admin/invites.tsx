"use client";

import { useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AdminPage, Section, Table, when } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

import { useAction } from "@/lib/browser/use-action";
import { confirmDialog } from "@/components/confirm-dialog";
type D = {
  invites: {
    id: string;
    email: string | null;
    code: string;
    used_at: string | null;
    created_at: string;
    expires_at?: string | null;
  }[];
  waitlist: { id: string; email: string; note: string | null; created_at: string }[];
  inviteOnly: boolean;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** "open · expires in 5 days" / "expired" */
function inviteState(expires: string | null | undefined): string {
  if (!expires) return "open";
  const ms = new Date(expires).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const days = Math.ceil(ms / 86_400_000);
  return days <= 1 ? "open · expires within a day" : `open · expires in ${days} days`;
}

export function Invites() {
  const { data, error, reload } = useAdmin<D>("/api/admin/invites");
  const [email, setEmail] = useState("");
  const emailOk = EMAIL_RE.test(email.trim());
  /** Emails an invite (email required), or makes a code to share yourself (codeOnly). */
  async function send(codeOnly: boolean) {
    if (!codeOnly && !emailOk) {
      toast.error("Enter a valid email address, or use “Create a code only”.");
      return;
    }
    const r = await adminCall<{
      invite: { code: string };
      emailed: boolean;
      status: "created" | "duplicate" | "resent";
    }>("/api/admin/invites", "POST", codeOnly ? {} : { email: email.trim() });
    if (r) {
      if (r.status === "duplicate")
        toast.info(`Already invited a moment ago (${r.invite.code}): no second email sent`);
      else if (r.status === "resent")
        toast.success(
          r.emailed
            ? `Reminder sent with the same code (${r.invite.code})`
            : `Couldn't email; the code is ${r.invite.code}`,
        );
      else if (codeOnly)
        toast.success(`Invite code ${r.invite.code} created. Copy it from the list below.`);
      else
        toast.success(
          r.emailed
            ? `Invite emailed (${r.invite.code})`
            : `Couldn't email; the code is ${r.invite.code}`,
        );
      if (!codeOnly) setEmail("");
      reload();
    }
  }
  const create = () => send(false);
  const codeOnlyAction = useAction(() => send(true));
  const createAction = useAction(create);
  return (
    <AdminPage title="Invites">
      {error && <p className="text-destructive text-sm">{error}</p>}
      {data && (
        <>
          <label className="flex max-w-md items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              Invite-only sign-up
              <span className="meta block">When off, anyone can create an account.</span>
            </span>
            <Switch
              checked={data.inviteOnly}
              onCheckedChange={async (v) =>
                (await adminCall(
                  "/api/admin/settings",
                  "PATCH",
                  { key: "invite_only", value: Boolean(v) },
                  "Saved",
                )) && reload()
              }
            />
          </label>
          <Section title="send an invite">
            <form
              onSubmit={createAction.onSubmit}
              className="flex max-w-md flex-wrap gap-2"
              noValidate
            >
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                aria-label="Email to invite"
                aria-invalid={email.length > 0 && !emailOk}
                className="min-w-0 flex-1"
              />
              <Button type="submit" pending={createAction.pending} disabled={!emailOk}>
                Email invite
              </Button>
              <p className="meta w-full">
                No email?{" "}
                <button
                  type="button"
                  className="hover:text-foreground underline underline-offset-2 disabled:opacity-50"
                  disabled={codeOnlyAction.pending}
                  onClick={() => void codeOnlyAction.run()}
                >
                  Create a code only
                </button>{" "}
                and share it yourself.
              </p>
            </form>
          </Section>
          <Section title={`invites · ${data.invites.length}`}>
            <Table head={["email", "code", "status", "created", ""]} empty={!data.invites.length}>
              {data.invites.map((i) => (
                <tr key={i.id}>
                  <td>{i.email ?? <span className="meta">code only</span>}</td>
                  <td>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-mono text-xs"
                      onClick={() =>
                        navigator.clipboard.writeText(i.code).then(() => toast.success("Copied"))
                      }
                    >
                      {i.code} <Copy className="size-3" />
                    </button>
                  </td>
                  <td className="text-xs">
                    {i.used_at ? `used ${when(i.used_at)}` : inviteState(i.expires_at)}
                  </td>
                  <td className="meta">{when(i.created_at)}</td>
                  <td>
                    {!i.used_at && (
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Revoke invite"
                        onClick={async () =>
                          (await confirmDialog({
                            title: "Revoke this invite?",
                            body: `The code ${i.code} stops working.`,
                            confirmLabel: "Revoke",
                            destructive: true,
                          })) &&
                          (await adminCall(
                            `/api/admin/invites/${i.id}`,
                            "DELETE",
                            undefined,
                            "Revoked",
                          )) &&
                          reload()
                        }
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </Section>
          <Section title={`waitlist · ${data.waitlist.length}`}>
            <Table head={["email", "note", "joined", ""]} empty={!data.waitlist.length}>
              {data.waitlist.map((w) => (
                <tr key={w.id}>
                  <td>{w.email}</td>
                  <td className="text-xs">{w.note}</td>
                  <td className="meta">{when(w.created_at)}</td>
                  <td className="flex gap-1">
                    <Button
                      size="xs"
                      onClick={async () =>
                        (await adminCall(`/api/admin/waitlist/${w.id}`, "POST", {}, "Invited")) &&
                        reload()
                      }
                    >
                      Invite
                    </Button>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      aria-label="Remove from waitlist"
                      onClick={async () =>
                        (await confirmDialog({
                          title: "Remove from the waitlist?",
                          body: w.email,
                          confirmLabel: "Remove",
                          destructive: true,
                        })) &&
                        (await adminCall(
                          `/api/admin/waitlist/${w.id}`,
                          "DELETE",
                          undefined,
                          "Removed",
                        )) &&
                        reload()
                      }
                    >
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          </Section>
        </>
      )}
    </AdminPage>
  );
}
