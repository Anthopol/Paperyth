import { beforeEach, describe, expect, it } from "vitest";
import { consume, getEntitlements, mergeEntitlements, periodResetsAt, periodStart, FREE_DEFAULTS, lengthAllowed } from "@/lib/entitlements";
import { resetDb } from "./helpers/state";
import type { FakeSupabase } from "./helpers/fake-supabase";

/** Mirrors the SQL consume_usage RPC: check-and-increment in one synchronous step (atomic). */
function installConsumeRpc(db: FakeSupabase) {
  db.rpcs.consume_usage = (a) => {
    const t = db.table("usage_counters");
    let row = t.find((r) => r.user_id === a.p_user && r.key === a.p_key && r.period === a.p_period && r.period_start === a.p_period_start);
    if (!row) {
      row = { user_id: a.p_user, key: a.p_key, period: a.p_period, period_start: a.p_period_start, used: 0 };
      t.push(row);
    }
    const lim = a.p_limit as number;
    const next = (row.used as number) + (a.p_amount as number);
    if (lim >= 0 && next > lim) return [{ ok: false, used: row.used }];
    row.used = next;
    return [{ ok: true, used: next }];
  };
}

let db: FakeSupabase;
beforeEach(() => {
  db = resetDb({
    plans: [{ id: "free", entitlements: { ...FREE_DEFAULTS, syntheses_per_day: 3 } }],
    user_plans: [
      { user_id: "u1", plan_id: "free", overrides: {} },
      { user_id: "u2", plan_id: "free", overrides: { syntheses_per_day: 10, podcast_mode: false } },
    ],
  });
  installConsumeRpc(db);
});

describe("entitlements", () => {
  it("user overrides beat plan values; wrong types are ignored", () => {
    const e = mergeEntitlements({ syntheses_per_day: 3, podcast_mode: true }, { syntheses_per_day: 9, podcast_mode: "yes", bogus: 1 });
    expect(e.syntheses_per_day).toBe(9);
    expect(e.podcast_mode).toBe(true);
    expect("bogus" in e).toBe(false);
  });

  it("loads plan + overrides for a user", async () => {
    expect((await getEntitlements("u1")).syntheses_per_day).toBe(3);
    const e2 = await getEntitlements("u2");
    expect(e2.syntheses_per_day).toBe(10);
    expect(e2.podcast_mode).toBe(false);
  });

  it("falls back to Free defaults for users without a plan row", async () => {
    expect(await getEntitlements("nobody")).toEqual(FREE_DEFAULTS);
  });

  it("computes UTC periods and reset times", () => {
    const now = new Date("2026-03-31T23:30:00Z");
    expect(periodStart("day", now)).toBe("2026-03-31");
    expect(periodStart("month", now)).toBe("2026-03-01");
    expect(periodResetsAt("day", now).toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(periodResetsAt("month", now).toISOString()).toBe("2026-04-01T00:00:00.000Z");
  });

  it("checks lengths against max_length", () => {
    expect(lengthAllowed({ ...FREE_DEFAULTS, max_length: "medium" }, "long")).toBe(false);
    expect(lengthAllowed({ ...FREE_DEFAULTS, max_length: "medium" }, "short")).toBe(true);
  });

  it("consume is atomic under concurrent calls", async () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const results = await Promise.all(Array.from({ length: 10 }, () => consume("u1", "syntheses_per_day", 1, now)));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(results.filter((r) => !r.ok)).toHaveLength(7);
    expect(db.table("usage_counters")[0].used).toBe(3);
  });

  it("resets per period", async () => {
    const day1 = new Date("2026-12-18T10:00:00Z");
    const day2 = new Date("2026-12-19T00:05:00Z");
    for (let i = 0; i < 3; i++) expect((await consume("u1", "syntheses_per_day", 1, day1)).ok).toBe(true);
    const blocked = await consume("u1", "syntheses_per_day", 1, day1);
    expect(blocked.ok).toBe(false);
    expect(blocked.resetsAt.toISOString()).toBe("2026-12-19T00:00:00.000Z");
    expect((await consume("u1", "syntheses_per_day", 1, day2)).ok).toBe(true);
  });

  it("user overrides raise the consumable limit", async () => {
    const now = new Date("2026-12-18T10:00:00Z");
    const r = await Promise.all(Array.from({ length: 12 }, () => consume("u2", "syntheses_per_day", 1, now)));
    expect(r.filter((x) => x.ok)).toHaveLength(10);
  });

  it("treats a negative limit as unlimited", async () => {
    db.table("user_plans")[0].overrides = { quiz_generations_per_day: -1 };
    const r = await consume("u1", "quiz_generations_per_day", 50);
    expect(r.ok).toBe(true);
    expect(r.remaining).toBe(Infinity);
  });
});
