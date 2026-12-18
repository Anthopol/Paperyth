import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/research/[id]/papers/route";
import { clearSettingsCache } from "@/lib/settings";
import { FREE_DEFAULTS } from "@/lib/entitlements";
import { call } from "./helpers/request";
import { resetDb, signIn } from "./helpers/state";
import type { FakeSupabase } from "./helpers/fake-supabase";

const CID = "11111111-1111-4111-8111-111111111111";
const PID = "22222222-2222-4222-8222-222222222222";
let db: FakeSupabase;

function cp(alias: string, status = "proposed", extra = {}) {
  return { collection_id: CID, alias, status, paper_id: `paper-${alias}`, document_id: null, is_abstract_only: false, ...extra };
}

beforeEach(() => {
  clearSettingsCache();
  db = resetDb({
    collections: [{ id: CID, user_id: "user-1", topic: "t", status: "curating", length: "short", level: "beginner" }],
    jobs: [{ collection_id: CID, steps: [{ name: "curate", status: "waiting" }], status: "pending" }],
    collection_papers: [cp("P1"), cp("P2"), cp("P3", "removed"), cp("P4")],
    papers: [{ id: PID, title: "Extra", has_fulltext: false }],
    plans: [{ id: "free", entitlements: FREE_DEFAULTS }],
    user_plans: [{ user_id: "user-1", plan_id: "free", overrides: { uploads_per_month: 1 } }],
  });
  db.rpcs.consume_usage = (a) => {
    const t = db.table("usage_counters");
    let row = t.find((r) => r.key === a.p_key);
    if (!row) t.push((row = { key: a.p_key, used: 0 }));
    if ((a.p_limit as number) >= 0 && (row.used as number) + (a.p_amount as number) > (a.p_limit as number)) return [{ ok: false, used: row.used }];
    row.used = (row.used as number) + (a.p_amount as number);
    return [{ ok: true, used: row.used }];
  };
  signIn("user-1");
});

const post = (body: unknown) => call(POST as never, "POST", `/api/research/${CID}/papers`, body, { id: CID });
const status = (alias: string) => db.table("collection_papers").find((r) => r.alias === alias)?.status;

describe("curation", () => {
  it("removes and restores papers", async () => {
    expect((await post({ action: "remove", alias: "P1" })).status).toBe(200);
    expect(status("P1")).toBe("removed");
    await post({ action: "restore", alias: "P3" });
    expect(status("P3")).toBe("kept");
  });

  it("404s on an unknown alias and 400s on a malformed one", async () => {
    expect((await post({ action: "remove", alias: "P99" })).status).toBe(404);
    expect((await post({ action: "remove", alias: "1; drop" })).status).toBe(400);
  });

  it("adds a paper from search-more with the next alias", async () => {
    const r = await post({ action: "add", paperId: PID });
    expect(r.body).toEqual({ alias: "P5", status: "kept" });
    expect(db.table("collection_papers").find((x) => x.alias === "P5")).toMatchObject({ is_abstract_only: true, reason: "Added by you" });
  });

  it("uploads text-only documents privately and counts them against the monthly limit", async () => {
    const text = "Body ".repeat(100);
    const r = await post({ action: "upload", title: "My PDF", text });
    expect(r.status).toBe(200);
    expect(db.table("user_documents")[0]).toMatchObject({ user_id: "user-1", title: "My PDF" });
    expect(db.table("collection_papers").find((x) => x.document_id)).toMatchObject({ status: "kept", alias: "P5" });
    const second = await post({ action: "upload", title: "Another", text });
    expect(second.status).toBe(429);
    expect(second.body.error).toBe("limit_reached");
  });

  it("refuses uploads when the uploads flag is off", async () => {
    db.table("app_settings").push({ key: "flag_uploads", value: false });
    clearSettingsCache();
    expect((await post({ action: "upload", title: "x", text: "y".repeat(300) })).status).toBe(403);
  });

  it("confirm keeps proposed papers, moves to writing and needs ≥3 papers", async () => {
    const r = await post({ action: "confirm" });
    expect(r.body).toMatchObject({ ok: true, kept: 3 });
    expect(status("P1")).toBe("kept");
    expect(status("P3")).toBe("removed");
    expect(db.table("collections")[0].status).toBe("writing");
    const steps = db.table("jobs")[0].steps as { name: string; status: string }[];
    expect(steps.find((s) => s.name === "curate")?.status).toBe("done");
  });

  it("refuses to confirm with fewer than 3 papers", async () => {
    await post({ action: "remove", alias: "P1" });
    await post({ action: "remove", alias: "P2" });
    expect((await post({ action: "confirm" })).status).toBe(409);
  });

  it("locks the set once writing has started", async () => {
    db.table("collections")[0].status = "writing";
    expect((await post({ action: "remove", alias: "P1" })).status).toBe(409);
  });

  it("returns 404 for someone else's research", async () => {
    db.table("collections")[0].user_id = "someone-else";
    // the fake has no RLS, so emulate it: the user client can't see the row
    db.tables.collections = [];
    expect((await post({ action: "keep_all" })).status).toBe(404);
  });

  it("requires sign-in", async () => {
    db.authUser = null;
    expect((await post({ action: "keep_all" })).status).toBe(401);
  });
});
