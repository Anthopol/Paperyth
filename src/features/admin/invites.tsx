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
type D = {
  invites: { id: string; email: string | null; code: string; used_at: string | null; created_at: string }[];
  waitlist: { id: string; email: string; note: string | null; created_at: string }[];
  inviteOnly: boolean;
};

export function Invites() {
  const { data, error, reload } = useAdmin<D>("/api/admin/invites");
  const [email, setEmail] = useState("");
  async function create(e: React.FormEvent) {
    e.preventDefault();
    const r = await adminCall<{ invite: { code: string }; emailed: boolean; status: "created" | "duplicate" | "resent" }>("/api/admin/invites", "POST", email ? { email } : {});
    if (r) {
      if (r.status === "duplicate") toast.info(`Already invited a moment ago (${r.invite.code}): no second email sent`);
      else if (r.status === "resent") toast.success(r.emailed ? `Reminder sent with the same code (${r.invite.code})` : `Couldn't email; the code is ${r.invite.code}`);
      else toast.success(r.emailed ? `Invite emailed (${r.invite.code})` : email ? `Couldn't email; the code is ${r.invite.code}` : `Invite code ${r.invite.code}`);
      setEmail("");
      reload();
    }
  }
  const createAction = useAction(create);
  return (
    <AdminPage title="Invites">
      {error && <p className="text-sm text-destructive">{error}</p>}
      {data && (
        <>
          <label className="flex max-w-md items-center justify-between gap-3 rounded-md border p-3 text-sm">
            <span>
              Invite-only sign-up
              <span className="meta block">When off, anyone can create an account.</span>
            </span>
            <Switch checked={data.inviteOnly} onCheckedChange={async (v) => (await adminCall("/api/admin/settings", "PATCH", { key: "invite_only", value: Boolean(v) }, "Saved")) && reload()} />
          </label>
          <Section title="send an invite">
            <form onSubmit={createAction.onSubmit} className="flex max-w-md gap-2">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email (optional: leave empty for a code only)" />
              <Button type="submit" pending={createAction.pending}>Invite</Button>
            </form>
          </Section>
          <Section title={`invites · ${data.invites.length}`}>
            <Table head={["email", "code", "status", "created", ""]} empty={!data.invites.length}>
              {data.invites.map((i) => (
                <tr key={i.id}>
                  <td>{i.email ?? <span className="meta">code only</span>}</td>
                  <td>
                    <button type="button" className="inline-flex items-center gap-1 font-mono text-xs" onClick={() => navigator.clipboard.writeText(i.code).then(() => toast.success("Copied"))}>
                      {i.code} <Copy className="size-3" />
                    </button>
                  </td>
                  <td className="text-xs">{i.used_at ? `used ${when(i.used_at)}` : "open"}</td>
                  <td className="meta">{when(i.created_at)}</td>
                  <td>
                    {!i.used_at && (
                      <Button size="icon-xs" variant="ghost" aria-label="Revoke invite" onClick={async () => (await adminCall(`/api/admin/invites/${i.id}`, "DELETE", undefined, "Revoked")) && reload()}>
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
                    <Button size="xs" onClick={async () => (await adminCall(`/api/admin/waitlist/${w.id}`, "POST", {}, "Invited")) && reload()}>
                      Invite
                    </Button>
                    <Button size="icon-xs" variant="ghost" aria-label="Remove from waitlist" onClick={async () => (await adminCall(`/api/admin/waitlist/${w.id}`, "DELETE", undefined, "Removed")) && reload()}>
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
