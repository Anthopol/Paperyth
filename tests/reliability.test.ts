import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as createResearch } from "@/app/api/research/route";
import { clearSettingsCache } from "@/lib/settings";
import { FREE_DEFAULTS } from "@/lib/entitlements";
import { setEmailSender } from "@/lib/email/send";
import type { EmailMessage } from "@/lib/email/types";
import { inviteByEmail, REINVITE_QUIET_MS } from "@/lib/admin/invites";
import { attemptTimeoutMs, createRouter } from "@/lib/llm/router";
import { ProviderError, type ProviderConfig } from "@/lib/llm/types";
import { splitFirst } from "@/features/audio/player-engine";
import { allowGpuFor, poolSizeFor } from "@/lib/tts/kokoro-browser";
import { call } from "./helpers/request";
import { resetDb, signIn } from "./helpers/state";
import type { FakeSupabase } from "./helpers/fake-supabase";

let db: FakeSupabase;
let mail: EmailMessage[] = [];

function usageRpc() {
  db.rpcs.consume_usage = (a) => {
    const t = db.table("usage_counters");
    let row = t.find((r) => r.key === a.p_key);
    if (!row) t.push((row = { key: a.p_key, used: 0 }));
    if ((a.p_limit as number) >= 0 && (row.used as number) + (a.p_amount as number) > (a.p_limit as number)) return [{ ok: false, used: row.used }];
    row.used = (row.used as number) + (a.p_amount as number);
    return [{ ok: true, used: row.used }];
  };
}

beforeEach(() => {
  clearSettingsCache();
  mail = [];
  setEmailSender({ id: "test", send: async (m) => void mail.push(m) });
  db = resetDb({ plans: [{ id: "free", entitlements: FREE_DEFAULTS }], user_plans: [{ user_id: "user-1", plan_id: "free", overrides: {} }] });
  usageRpc();
  signIn("user-1");
});

afterEach(() => setEmailSender(null));

describe("no double actions on the server", () => {
  it("the same idea sent twice opens one research and uses one credit", async () => {
    const body = { topic: "Benin bronzes and restitution", thesis: null, yearFrom: null, yearTo: null, level: "beginner", length: "short" };
    const a = await call(createResearch as never, "POST", "/api/research", body);
    const b = await call(createResearch as never, "POST", "/api/research", body);
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect((b.body as { id: string }).id).toBe((a.body as { id: string }).id);
    expect(db.table("collections")).toHaveLength(1);
    expect(db.table("jobs")).toHaveLength(1);
    expect(db.table("usage_counters").find((r) => r.key === "syntheses_per_day")?.used).toBe(1);
  });

  it("a different idea is a new research", async () => {
    const base = { thesis: null, yearFrom: null, yearTo: null, level: "beginner", length: "short" };
    await call(createResearch as never, "POST", "/api/research", { ...base, topic: "first idea here" });
    await call(createResearch as never, "POST", "/api/research", { ...base, topic: "second idea here" });
    expect(db.table("collections")).toHaveLength(2);
  });

  it("inviting the same address twice sends one email; later it re-sends the same code", async () => {
    const t0 = new Date("2026-12-28T10:00:00Z");
    const opts = { email: "Ada@Example.com", invitedBy: "admin-1", inviterName: "Francis" };
    const first = await inviteByEmail(db as never, { ...opts, now: t0 });
    const again = await inviteByEmail(db as never, { ...opts, now: new Date(t0.getTime() + 2_000) });
    expect(first.status).toBe("created");
    expect(again).toMatchObject({ status: "duplicate", emailed: false });
    expect(again.invite.code).toBe(first.invite.code);
    expect(db.table("invites")).toHaveLength(1);
    expect(mail).toHaveLength(1);

    const later = await inviteByEmail(db as never, { ...opts, now: new Date(t0.getTime() + REINVITE_QUIET_MS + 1) });
    expect(later).toMatchObject({ status: "resent", emailed: true });
    expect(db.table("invites")).toHaveLength(1);
    expect(mail).toHaveLength(2);
    expect(JSON.stringify(mail[1])).toContain(first.invite.code);
  });

  it("a used invite doesn't block a new one", async () => {
    db.table("invites").push({ id: "old", email: "ada@example.com", code: "OLDCODE1", created_at: new Date().toISOString(), used_at: new Date().toISOString() });
    const r = await inviteByEmail(db as never, { email: "ada@example.com", invitedBy: "admin-1", inviterName: "F" });
    expect(r.status).toBe("created");
    expect(r.invite.code).not.toBe("OLDCODE1");
  });
});

describe("router time budget", () => {
  const cfg = (provider: string): ProviderConfig => ({
    id: provider,
    provider,
    model: `${provider}-m`,
    tasks: [],
    priority: 10,
    enabled: true,
    isPaid: false,
    rpm: null,
    rpd: null,
    tpm: null,
    costInPerM: 0,
    costOutPerM: 0,
    tiers: ["free_only"],
  });

  it("stops trying more models when the request's time is used up, and asks to retry shortly", async () => {
    let t = 0;
    const tried: string[] = [];
    const router = createRouter({
      loadConfigs: async () => [cfg("groq"), cfg("gemini"), cfg("openrouter")],
      adapterFor: (c) => ({
        id: c.provider,
        chat: async () => {
          tried.push(c.provider);
          t += 45_000; // each model is slow and then fails
          throw new ProviderError("timeout", 408, true);
        },
        estimateCost: () => 0,
      }),
      stats: async () => ({ minuteRequests: 0, minuteTokens: 0, dayRequests: 0 }),
      log: async () => undefined,
      now: () => new Date(1_800_000_000_000 + t),
    });
    const r = await router.callLLM({ task: "note", messages: [{ role: "user", content: "x" }] });
    expect(tried).toEqual(["groq"]); // 45 s used of 50 s: no time for another
    expect(r.status).toBe("quota_exhausted");
  });

  it("gives longer answers more time per model", () => {
    expect(attemptTimeoutMs(1400)).toBe(36_000);
    expect(attemptTimeoutMs(100)).toBe(20_000);
    expect(attemptTimeoutMs(10_000)).toBe(45_000);
  });
});

describe("read aloud", () => {
  it("splits a long first clip so sound starts sooner", () => {
    const text =
      "The Benin Bronzes were taken from the royal palace in 1897 during a punitive expedition. They were then sold across Europe, and many are still held in museums today.";
    const items = splitFirst([{ text, speaker: "A", chapter: 0 } as never, { text: "Next.", speaker: "A", chapter: 0 } as never]);
    expect(items).toHaveLength(3);
    expect((items[0] as { text: string }).text).toBe("The Benin Bronzes were taken from the royal palace in 1897 during a punitive expedition.");
    expect((items[1] as { text: string }).text.startsWith("They were")).toBe(true);
    expect(splitFirst([{ text: "Short one.", speaker: "A", chapter: 0 } as never])).toHaveLength(1);
  });

  it("runs several speech workers only where the device can take it", () => {
    expect(poolSizeFor({ hardwareConcurrency: 12, deviceMemory: 8, userAgent: "Windows" })).toBe(3);
    expect(poolSizeFor({ hardwareConcurrency: 4, deviceMemory: 8, userAgent: "Windows" })).toBe(1);
    expect(poolSizeFor({ hardwareConcurrency: 8, deviceMemory: 4, userAgent: "Mac" })).toBe(2);
    expect(poolSizeFor({ hardwareConcurrency: 8, deviceMemory: 8, userAgent: "Android Mobile" })).toBe(2);
    expect(poolSizeFor({ hardwareConcurrency: 4, deviceMemory: 4, userAgent: "iPhone" })).toBe(1);
  });

  it("downloads the big graphics-card voice only on a fast connection", () => {
    expect(allowGpuFor({})).toBe(true);
    expect(allowGpuFor({ connection: { effectiveType: "4g", downlink: 20 } })).toBe(true);
    expect(allowGpuFor({ connection: { effectiveType: "4g", downlink: 3 } })).toBe(false);
    expect(allowGpuFor({ connection: { effectiveType: "3g", downlink: 10 } })).toBe(false);
    expect(allowGpuFor({ connection: { saveData: true, downlink: 50 } })).toBe(false);
  });
});
