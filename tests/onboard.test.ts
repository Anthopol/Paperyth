import { beforeEach, describe, expect, it } from "vitest";
import { ensureProfile } from "@/lib/auth/onboard";
import { clearSettingsCache } from "@/lib/settings";
import { resetDb } from "./helpers/state";
import type { FakeSupabase } from "./helpers/fake-supabase";

let db: FakeSupabase;
beforeEach(() => {
  clearSettingsCache();
  process.env.ADMIN_BOOTSTRAP_EMAIL = "boss@example.com";
  db = resetDb({
    app_settings: [{ key: "invite_only", value: true }],
    invites: [
      { id: "i1", code: "ABCD-1234", email: null, used_by: null },
      { id: "i2", code: "EMAIL-ONLY", email: "invited@example.com", used_by: null },
    ],
  });
});

describe("sign-up gate", () => {
  it("rejects new users without an invite and removes the auth user", async () => {
    const r = await ensureProfile({ id: "x", email: "stranger@example.com" });
    expect(r).toEqual({ ok: false, reason: "invite_required" });
    expect(db.deletedUsers).toContain("x");
    expect(db.table("profiles")).toHaveLength(0);
  });

  it("accepts a valid invite code once, creates profile + free plan", async () => {
    const r = await ensureProfile({ id: "a", email: "a@example.com" }, "abcd-1234");
    expect(r).toMatchObject({ ok: true, created: true, role: "user" });
    expect(db.table("user_plans")[0]).toMatchObject({ user_id: "a", plan_id: "free" });
    expect(db.table("invites").find((i) => i.id === "i1")?.used_by).toBe("a");
    const again = await ensureProfile({ id: "b", email: "b@example.com" }, "ABCD-1234");
    expect(again.ok).toBe(false);
  });

  it("accepts an invite addressed to the user's email", async () => {
    expect((await ensureProfile({ id: "c", email: "Invited@Example.com" })).ok).toBe(true);
  });

  it("lets the bootstrap email in as admin", async () => {
    const r = await ensureProfile({ id: "boss", email: "BOSS@example.com" });
    expect(r).toMatchObject({ ok: true, role: "admin" });
    expect(db.table("profiles")[0].role).toBe("admin");
  });

  it("lets anyone in when invite_only is off", async () => {
    db.table("app_settings")[0].value = false;
    clearSettingsCache();
    expect((await ensureProfile({ id: "d", email: "d@example.com" })).ok).toBe(true);
  });

  it("blocks suspended users", async () => {
    db.table("profiles").push({ id: "s", role: "user", suspended: true });
    expect(await ensureProfile({ id: "s", email: "s@example.com" })).toEqual({ ok: false, reason: "suspended" });
  });
});
