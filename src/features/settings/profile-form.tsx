"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { Profile } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/native-select";
import { useAction } from "@/lib/browser/use-action";
import { clampLength, lengthAllowedBy, NOT_ON_PLAN, type Length } from "@/lib/plan-access";

export function ProfileForm({ profile, email, maxLength }: { profile: Profile & { bio?: string | null }; email: string | null; maxLength: Length }) {
  const router = useRouter();
  const [form, setForm] = useState({
    display_name: profile.display_name ?? "",
    username: profile.username ?? "",
    bio: profile.bio ?? "",
    default_level: profile.default_level,
    default_length: clampLength(profile.default_length, maxLength),
  });
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch("/api/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, username: form.username || null, bio: form.bio || null }),
    });
    setSaving(false);
    if (res.ok) {
      toast.success("Saved");
      router.refresh();
    } else {
      const b = (await res.json().catch(() => ({}))) as { message?: string; issues?: { message: string }[] };
      toast.error(b.issues?.[0]?.message ?? b.message ?? "Couldn't save");
    }
  }
  const saveAction = useAction(save);

  return (
    <form onSubmit={saveAction.onSubmit} className="space-y-5">
      <p className="meta">signed in as {email}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="dn">Display name</Label>
          <Input id="dn" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="un">Username (for public pages)</Label>
          <Input id="un" className="font-mono" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} placeholder="ada_researcher" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="bio">Short bio</Label>
        <Textarea id="bio" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={3} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="lvl">Default reading level</Label>
          <NativeSelect id="lvl" value={form.default_level} onChange={(e) => setForm({ ...form, default_level: e.target.value as Profile["default_level"] })}>
            <option value="beginner">Beginner</option>
            <option value="professional">Professional</option>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="len">Default length</Label>
          <NativeSelect id="len" value={form.default_length} onChange={(e) => setForm({ ...form, default_length: e.target.value as Profile["default_length"] })}>
            {(
              [
                ["long", "Long deep review"],
                ["medium", "Medium"],
                ["short", "Short"],
              ] as const
            ).map(([v, label]) => (
              <option key={v} value={v} disabled={!lengthAllowedBy(maxLength, v)}>
                {label}
                {lengthAllowedBy(maxLength, v) ? "" : ` · ${NOT_ON_PLAN}`}
              </option>
            ))}
          </NativeSelect>
          {maxLength !== "long" && <p className="meta">Your plan allows up to {maxLength}.</p>}
        </div>
      </div>
      <Button type="submit" pending={saveAction.pending} disabled={saving}>
        {saving ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
