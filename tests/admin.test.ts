import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NextRequest } from "next/server";
import { setEmailSender } from "@/lib/email/send";
import type { EmailMessage } from "@/lib/email/types";
import { clearSettingsCache } from "@/lib/settings";
import { clearProviderCache } from "@/lib/llm/config";
import { issueEmailCode, verifyEmailCode, MAX_ATTEMPTS } from "@/lib/admin/codes";
import * as dashboard from "@/app/api/admin/dashboard/route";
import * as users from "@/app/api/admin/users/route";
import * as user from "@/app/api/admin/users/[uid]/route";
import * as invites from "@/app/api/admin/invites/route";
import * as invite from "@/app/api/admin/invites/[iid]/route";
import * as waitlist from "@/app/api/admin/waitlist/[wid]/route";
import * as providers from "@/app/api/admin/providers/route";
import * as provider from "@/app/api/admin/providers/[pid]/route";
import * as plans from "@/app/api/admin/plans/route";
import * as plan from "@/app/api/admin/plans/[planId]/route";
import * as prices from "@/app/api/admin/plans/[planId]/prices/route";
import * as price from "@/app/api/admin/prices/[priceId]/route";
import * as settings from "@/app/api/admin/settings/route";
import * as moderation from "@/app/api/admin/moderation/route";
import * as moderate from "@/app/api/admin/moderation/[sid]/route";
import * as auditRoute from "@/app/api/admin/audit/route";
import * as payments from "@/app/api/admin/payments/route";
import * as recovery from "@/app/api/admin/recovery-codes/route";
import * as factor from "@/app/api/admin/security/factors/[fid]/route";
import * as stepEmail from "@/app/api/admin/step-up/email/route";
import * as stepVerify from "@/app/api/admin/step-up/verify/route";
import { resetDb, signIn, state } from "./helpers/state";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- one table of handlers with different param shapes
type H = (r: NextRequest, c: { params: Promise<any> }) => Promise<Response>;

const ADMIN = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BOB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SID = "22222222-2222-4222-8222-222222222222";
const PROV = "33333333-3333-4333-8333-333333333333";
const PRICE = "44444444-4444-4444-8444-444444444444";
const INV = "55555555-5555-4555-8555-555555555555";
const WAIT = "66666666-6666-4666-8666-666666666666";
const FACTOR = "77777777-7777-4777-8777-777777777777";
const U = "http://localhost:3000/api/admin";

let db: FakeSupabase;
let mail: EmailMessage[];

function asAdmin(aal: "aal1" | "aal2" = "aal2", session = "sess-1") {
  signIn(ADMIN, { email: "admin@example.com", aal, session_id: session });
  const p = state.user.table("profiles").find((x) => x.id === ADMIN)!;
  p.role = "admin";
}

beforeEach(() => {
  clearSettingsCache();
  clearProviderCache();
  mail = [];
  setEmailSender({ id: "test", send: async (m) => void mail.push(m) });
  db = resetDb({
    profiles: [{ id: BOB, email: "bob@example.com", display_name: "Bob", role: "user", suspended: false }],
    plans: [
      { id: "free", name: "Free", entitlements: {}, sort: 0, active: true },
      { id: "pro", name: "Pro", entitlements: { syntheses_per_day: 20 }, sort: 1, active: true },
    ],
    plan_prices: [{ id: PRICE, plan_id: "pro", gateway: "paystack", currency: "NGN", interval: "month", amount_minor: 500000, active: true }],
    user_plans: [{ user_id: BOB, plan_id: "free", overrides: {} }],
    ai_providers: [{ id: PROV, provider: "groq", model: null, tasks: [], priority: 10, enabled: true, is_paid: false, tiers: ["free_only", "paid_first"] }],
    syntheses: [{ id: SID, user_id: BOB, collection_id: "c1", title: "Bob's page", visibility: "public", public_slug: "bobs-page-abc123", published_at: "2026-01-01T00:00:00Z" }],
    invites: [{ id: INV, email: "x@example.com", code: "ABCDEFGH", used_at: null }],
    waitlist: [{ id: WAIT, email: "wait@example.com" }],
    app_settings: [],
    audit_log: [],
    email_codes: [],
    admin_step_up: [],
    recovery_codes: [],
    notifications: [],
    moderation_actions: [],
    usage_counters: [],
    llm_usage: [],
    audio_assets: [],
    payments: [],
    subscriptions: [],
    billing_events: [],
    collections: [],
  });
  db.factors = [{ id: FACTOR, factor_type: "totp", status: "verified" }];
});
afterEach(() => setEmailSender(null));

/** Every admin endpoint with a valid request. */
const ROUTES: { name: string; h: H; method: string; url: string; body?: unknown; params?: Record<string, string>; mutates: boolean }[] = [
  { name: "dashboard", h: dashboard.GET as H, method: "GET", url: `${U}/dashboard`, mutates: false },
  { name: "users", h: users.GET as H, method: "GET", url: `${U}/users`, mutates: false },
  { name: "user", h: user.GET as H, method: "GET", url: `${U}/users/${BOB}`, params: { uid: BOB }, mutates: false },
  { name: "user patch", h: user.PATCH as H, method: "PATCH", url: `${U}/users/${BOB}`, params: { uid: BOB }, body: { plan_id: "pro", overrides: { syntheses_per_day: 9 } }, mutates: true },
  { name: "invites", h: invites.GET as H, method: "GET", url: `${U}/invites`, mutates: false },
  { name: "invite create", h: invites.POST as H, method: "POST", url: `${U}/invites`, body: { email: "new@example.com" }, mutates: true },
  { name: "invite revoke", h: invite.DELETE as H, method: "DELETE", url: `${U}/invites/${INV}`, params: { iid: INV }, mutates: true },
  { name: "waitlist invite", h: waitlist.POST as H, method: "POST", url: `${U}/waitlist/${WAIT}`, params: { wid: WAIT }, mutates: true },
  { name: "providers", h: providers.GET as H, method: "GET", url: `${U}/providers`, mutates: false },
  { name: "provider create", h: providers.POST as H, method: "POST", url: `${U}/providers`, body: { provider: "gemini", priority: 5 }, mutates: true },
  { name: "provider patch", h: provider.PATCH as H, method: "PATCH", url: `${U}/providers/${PROV}`, params: { pid: PROV }, body: { enabled: false }, mutates: true },
  { name: "plans", h: plans.GET as H, method: "GET", url: `${U}/plans`, mutates: false },
  { name: "plan create", h: plans.POST as H, method: "POST", url: `${U}/plans`, body: { id: "team", name: "Team", entitlements: { syntheses_per_day: 50 } }, mutates: true },
  { name: "plan patch", h: plan.PATCH as H, method: "PATCH", url: `${U}/plans/pro`, params: { planId: "pro" }, body: { name: "Pro+" }, mutates: true },
  { name: "price create", h: prices.POST as H, method: "POST", url: `${U}/plans/pro/prices`, params: { planId: "pro" }, body: { gateway: "paystack", currency: "usd", interval: "year", amount_minor: 5000 }, mutates: true },
  { name: "price patch", h: price.PATCH as H, method: "PATCH", url: `${U}/prices/${PRICE}`, params: { priceId: PRICE }, body: { active: false }, mutates: true },
  { name: "settings", h: settings.GET as H, method: "GET", url: `${U}/settings`, mutates: false },
  { name: "setting patch", h: settings.PATCH as H, method: "PATCH", url: `${U}/settings`, body: { key: "flag_uploads", value: false }, mutates: true },
  { name: "moderation", h: moderation.GET as H, method: "GET", url: `${U}/moderation`, mutates: false },
  { name: "unpublish", h: moderate.POST as H, method: "POST", url: `${U}/moderation/${SID}`, params: { sid: SID }, body: { reason: "Copyrighted images" }, mutates: true },
  { name: "audit", h: auditRoute.GET as H, method: "GET", url: `${U}/audit`, mutates: false },
  { name: "payments", h: payments.GET as H, method: "GET", url: `${U}/payments`, mutates: false },
  { name: "recovery codes", h: recovery.POST as H, method: "POST", url: `${U}/recovery-codes`, body: {}, mutates: true },
  { name: "factor delete", h: factor.DELETE as H, method: "DELETE", url: `${U}/security/factors/${FACTOR}`, params: { fid: FACTOR }, mutates: true },
  { name: "price delete", h: price.DELETE as H, method: "DELETE", url: `${U}/prices/${PRICE}`, params: { priceId: PRICE }, mutates: true },
  { name: "provider delete", h: provider.DELETE as H, method: "DELETE", url: `${U}/providers/${PROV}`, params: { pid: PROV }, mutates: true },
];

describe("admin guard", () => {
  it("hides every admin route from non-admins", async () => {
    signIn(BOB, { aal: "aal2" });
    for (const r of ROUTES) expect((await call(r.h, r.method, r.url, r.body, r.params)).status, r.name).toBe(404);
  });

  it("blocks admins without a second factor from every admin route", async () => {
    asAdmin("aal1");
    for (const r of ROUTES) {
      const res = await call(r.h, r.method, r.url, r.body, r.params);
      expect(res.status, r.name).toBe(403);
      expect(res.body.error).toBe("mfa_required");
    }
    expect(db.table("audit_log")).toHaveLength(0);
  });

  it("lets aal2 admins in, and every mutation writes the audit log", async () => {
    asAdmin("aal2");
    for (const r of ROUTES) {
      const before = db.table("audit_log").length;
      const res = await call(r.h, r.method, r.url, r.body, r.params);
      expect(res.status, `${r.name}: ${JSON.stringify(res.body)}`).toBeLessThan(300);
      if (r.mutates) expect(db.table("audit_log").length, r.name).toBeGreaterThan(before);
      else expect(db.table("audit_log").length, r.name).toBe(before);
    }
    expect(db.table("audit_log").every((a) => a.admin_id === ADMIN)).toBe(true);
  });

  it("stops an admin from locking themselves out", async () => {
    asAdmin("aal2");
    const r = await call(user.PATCH as H, "PATCH", `${U}/users/${ADMIN}`, { role: "user" }, { uid: ADMIN });
    expect(r.status).toBe(400);
  });

  it("validates plan entitlements and settings values", async () => {
    asAdmin("aal2");
    expect((await call(user.PATCH as H, "PATCH", `${U}/users/${BOB}`, { overrides: { syntheses_per_day: "lots" } }, { uid: BOB })).status).toBe(400);
    expect((await call(user.PATCH as H, "PATCH", `${U}/users/${BOB}`, { overrides: { made_up: 1 } }, { uid: BOB })).status).toBe(400);
    expect((await call(settings.PATCH as H, "PATCH", `${U}/settings`, { key: "grace_days", value: "soon" })).status).toBe(400);
    expect((await call(settings.PATCH as H, "PATCH", `${U}/settings`, { key: "not_a_setting", value: true })).status).toBe(400);
  });
});

describe("moderation", () => {
  it("unpublish removes public access and tells the owner", async () => {
    asAdmin("aal2");
    await call(moderate.POST as H, "POST", `${U}/moderation/${SID}`, { reason: "Copyrighted images" }, { sid: SID });
    expect(db.table("syntheses")[0].visibility).toBe("private");
    expect(db.table("moderation_actions")[0]).toMatchObject({ synthesis_id: SID, action: "unpublish", reason: "Copyrighted images" });
    expect(db.table("notifications")[0]).toMatchObject({ user_id: BOB, kind: "moderation" });
    expect(mail.some((m) => m.to === "bob@example.com")).toBe(true);
  });
});

describe("email code step-up", () => {
  const SEND = `${U}/step-up/email`;
  const VERIFY = `${U}/step-up/verify`;
  const codeFromMail = () => /(\d{6})/.exec(mail.at(-1)!.text)![1];

  it("is refused when the setting is off", async () => {
    asAdmin("aal1");
    const r = await call(stepEmail.POST as H, "POST", SEND, {});
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("fallback_disabled");
    expect((await call(stepVerify.POST as H, "POST", VERIFY, { method: "email", code: "123456" })).status).toBe(403);
  });

  it("grants a session-bound step-up that the guard accepts", async () => {
    db.table("app_settings").push({ key: "admin_email_fallback", value: true });
    asAdmin("aal1", "sess-A");
    expect((await call(stepEmail.POST as H, "POST", SEND, {})).status).toBe(200);
    expect(db.table("email_codes")[0].code_hash).not.toContain(codeFromMail());
    const ok = await call(stepVerify.POST as H, "POST", VERIFY, { method: "email", code: codeFromMail() });
    expect(ok.status).toBe(200);
    expect(db.table("admin_step_up")[0]).toMatchObject({ user_id: ADMIN, session_id: "sess-A", method: "email_code" });
    expect(db.table("audit_log").map((a) => a.action)).toContain("admin.step_up.email_code");
    expect(mail.at(-1)!.subject).toContain("fallback");
    expect((await call(dashboard.GET as H, "GET", `${U}/dashboard`)).status).toBe(200);
    // another session of the same admin is not stepped up
    asAdmin("aal1", "sess-B");
    expect((await call(dashboard.GET as H, "GET", `${U}/dashboard`)).status).toBe(403);
  });

  it("codes are single-use", async () => {
    db.table("app_settings").push({ key: "admin_email_fallback", value: true });
    asAdmin("aal1");
    await call(stepEmail.POST as H, "POST", SEND, {});
    const code = codeFromMail();
    expect((await call(stepVerify.POST as H, "POST", VERIFY, { method: "email", code })).status).toBe(200);
    expect((await call(stepVerify.POST as H, "POST", VERIFY, { method: "email", code })).status).toBe(400);
  });

  it("expire after 10 minutes", async () => {
    const now = new Date("2026-01-01T10:00:00Z");
    const code = await issueEmailCode(db as never, ADMIN, "admin_step_up", now);
    await expect(verifyEmailCode(db as never, ADMIN, "admin_step_up", code, new Date("2026-01-01T10:10:01Z"))).rejects.toMatchObject({ code: "code_expired" });
  });

  it("lock after 5 wrong attempts, even for the right code", async () => {
    const code = await issueEmailCode(db as never, ADMIN, "admin_step_up");
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < MAX_ATTEMPTS; i++) await expect(verifyEmailCode(db as never, ADMIN, "admin_step_up", wrong)).rejects.toBeTruthy();
    await expect(verifyEmailCode(db as never, ADMIN, "admin_step_up", code)).rejects.toMatchObject({ code: "code_locked" });
  });

  it("are rate limited", async () => {
    const t0 = new Date("2026-01-01T10:00:00Z");
    await issueEmailCode(db as never, ADMIN, "admin_step_up", t0);
    await expect(issueEmailCode(db as never, ADMIN, "admin_step_up", new Date(t0.getTime() + 10_000))).rejects.toMatchObject({ code: "rate_limited" });
    await issueEmailCode(db as never, ADMIN, "admin_step_up", new Date(t0.getTime() + 61_000));
    await issueEmailCode(db as never, ADMIN, "admin_step_up", new Date(t0.getTime() + 122_000));
    await expect(issueEmailCode(db as never, ADMIN, "admin_step_up", new Date(t0.getTime() + 183_000))).rejects.toMatchObject({ code: "rate_limited" });
  });

  it("a new code replaces the old one", async () => {
    const t0 = new Date("2026-01-01T10:00:00Z");
    const first = await issueEmailCode(db as never, ADMIN, "admin_step_up", t0);
    await issueEmailCode(db as never, ADMIN, "admin_step_up", new Date(t0.getTime() + 61_000));
    await expect(verifyEmailCode(db as never, ADMIN, "admin_step_up", first, new Date(t0.getTime() + 62_000))).rejects.toBeTruthy();
  });
});

describe("recovery codes", () => {
  it("are created at aal2, work once for a step-up, even with the email fallback off", async () => {
    asAdmin("aal2");
    const r = await call(recovery.POST as H, "POST", `${U}/recovery-codes`, {});
    const codes = r.body.codes as string[];
    expect(codes).toHaveLength(10);
    expect(JSON.stringify(db.table("recovery_codes"))).not.toContain(codes[0]);
    asAdmin("aal1", "sess-R");
    expect((await call(stepVerify.POST as H, "POST", `${U}/step-up/verify`, { method: "recovery", code: codes[0].toLowerCase() })).status).toBe(200);
    expect((await call(dashboard.GET as H, "GET", `${U}/dashboard`)).status).toBe(200);
    expect((await call(stepVerify.POST as H, "POST", `${U}/step-up/verify`, { method: "recovery", code: codes[0] })).status).toBe(400);
  });
});
