"use client";

import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/native-select";
import { Input } from "@/components/ui/input";
import { AdminPage, Section } from "./ui";
import { adminCall, useAdmin } from "./use-admin";

type S = Record<string, unknown>;

const TOGGLES: { key: string; label: string; help: string }[] = [
  {
    key: "flag_podcast_mode",
    label: "Podcast mode",
    help: "Two-host audio scripts (one AI call per chapter).",
  },
  { key: "flag_public_pages", label: "Public pages", help: "Users can publish syntheses." },
  { key: "flag_uploads", label: "PDF uploads", help: "Users can add their own PDFs." },
  {
    key: "flag_semantic_search",
    label: "Semantic search",
    help: "On-device embeddings in library search.",
  },
  {
    key: "invite_only",
    label: "Invite-only sign-up",
    help: "New accounts need an invite; others join the waitlist.",
  },
  {
    key: "passkeys_enabled",
    label: "Passkey sign-in",
    help: "Magic link and Google stay available.",
  },
  {
    key: "admin_email_fallback",
    label: "Admin email-code step-up",
    help: "Off by default. An emailed code gives 15 minutes of admin access.",
  },
];

export function SettingsAdmin() {
  const { data, error, reload } = useAdmin<{ settings: S }>("/api/admin/settings");
  const set = async (key: string, value: unknown) => {
    if (await adminCall("/api/admin/settings", "PATCH", { key, value }, "Saved")) reload();
  };
  const s = data?.settings;
  return (
    <AdminPage title="Settings and feature flags" kicker="app_settings">
      {error && <p className="text-destructive text-sm">{error}</p>}
      {!s && !error && <p className="meta">loading…</p>}
      {s && (
        <>
          <Section title="feature switches">
            <div className="grid gap-2 md:grid-cols-2">
              {TOGGLES.map((t) => (
                <label
                  key={t.key}
                  className="flex items-center justify-between gap-3 rounded-md border p-3 text-sm"
                >
                  <span>
                    {t.label}
                    <span className="meta block">{t.help}</span>
                  </span>
                  <Switch
                    checked={Boolean(s[t.key])}
                    onCheckedChange={(v) => set(t.key, Boolean(v))}
                  />
                </label>
              ))}
            </div>
            <p className="meta">Payments have their own switch on the Payments page.</p>
          </Section>
          <Section title="defaults">
            <div className="flex flex-wrap gap-4">
              <label className="space-y-1">
                <span className="meta block">research level</span>
                <NativeSelect
                  value={String(s.default_level)}
                  onChange={(e) => set("default_level", e.target.value)}
                  className="w-44"
                >
                  <option value="beginner">beginner</option>
                  <option value="professional">professional</option>
                </NativeSelect>
              </label>
              <label className="space-y-1">
                <span className="meta block">synthesis length</span>
                <NativeSelect
                  value={String(s.default_length)}
                  onChange={(e) => set("default_length", e.target.value)}
                  className="w-44"
                >
                  <option value="short">short</option>
                  <option value="medium">medium</option>
                  <option value="long">long</option>
                </NativeSelect>
              </label>
              <label className="space-y-1">
                <span className="meta block">invite codes expire after (days)</span>
                <Input
                  type="number"
                  min={1}
                  max={90}
                  defaultValue={Number(s.invite_expiry_days ?? 14)}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isInteger(v) && v >= 1 && v <= 90 && v !== s.invite_expiry_days)
                      set("invite_expiry_days", v);
                  }}
                  className="h-8 w-28 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="meta block">billing grace days</span>
                <Input
                  type="number"
                  min={0}
                  max={60}
                  defaultValue={Number(s.grace_days)}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isInteger(v) && v !== s.grace_days) set("grace_days", v);
                  }}
                  className="h-8 w-28 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="meta block">active payment gateways (comma separated)</span>
                <Input
                  defaultValue={
                    Array.isArray(s.active_gateways)
                      ? (s.active_gateways as string[]).join(", ")
                      : ""
                  }
                  onBlur={(e) => {
                    const v = e.target.value
                      .split(",")
                      .map((x) => x.trim().toLowerCase())
                      .filter(Boolean);
                    if (JSON.stringify(v) !== JSON.stringify(s.active_gateways))
                      set("active_gateways", v);
                  }}
                  className="h-8 w-64 font-mono"
                />
              </label>
            </div>
          </Section>
        </>
      )}
    </AdminPage>
  );
}
