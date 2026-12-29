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
    expect(await ensureProfile({ id: "s", email: "s@example.com" })).toEqual({
      ok: false,
      reason: "suspended",
    });
  });
});

describe("invite codes: once, and they expire", () => {
  it("refuses an expired code, and an expired invite addressed to the email", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    db.table("invites").push({
      id: "old",
      code: "OLDCODE1",
      email: null,
      used_by: null,
      expires_at: past,
    });
    db.table("invites").push({
      id: "old2",
      code: "OLDCODE2",
      email: "late@example.com",
      used_by: null,
      expires_at: past,
    });
    expect((await ensureProfile({ id: "e1", email: "e1@example.com" }, "OLDCODE1")).ok).toBe(false);
    expect((await ensureProfile({ id: "e2", email: "late@example.com" })).ok).toBe(false);
    expect(db.table("invites").find((i) => i.id === "old")?.used_by).toBeNull();
  });

  it("accepts a code before it expires", async () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    db.table("invites").push({
      id: "new",
      code: "NEWCODE1",
      email: null,
      used_by: null,
      expires_at: future,
    });
    expect((await ensureProfile({ id: "n1", email: "n1@example.com" }, "NEWCODE1")).ok).toBe(true);
  });

  it("two people using the same code at the same moment: exactly one gets in", async () => {
    const [a, b] = await Promise.all([
      ensureProfile({ id: "r1", email: "r1@example.com" }, "ABCD-1234"),
      ensureProfile({ id: "r2", email: "r2@example.com" }, "ABCD-1234"),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(db.table("profiles")).toHaveLength(1);
    const loser = a.ok ? "r2" : "r1";
    expect(db.deletedUsers).toContain(loser);
  });

  it("a code sent to one email can't be used by another", async () => {
    expect(
      (await ensureProfile({ id: "z", email: "someone-else@example.com" }, "EMAIL-ONLY")).ok,
    ).toBe(false);
  });
});
