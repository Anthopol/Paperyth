import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { POST as semantic } from "@/app/api/library/semantic/route";
import manifest from "@/app/manifest";
import { clearSettingsCache } from "@/lib/settings";
import { resetDb, signIn } from "./helpers/state";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

const ME = "11111111-1111-4111-8111-111111111111";
const P1 = "aaaaaaaa-0000-4000-8000-000000000001";
const P2 = "aaaaaaaa-0000-4000-8000-000000000002";
const C1 = "cccccccc-0000-4000-8000-000000000001";
const vec = Array.from({ length: 384 }, (_, i) => (i % 7) / 10);

let db: FakeSupabase;
beforeEach(() => {
  clearSettingsCache();
  db = resetDb({
    papers: [
      { id: P1, title: "Pigment trade in Venice", year: 1998 },
      { id: P2, title: "Unrelated", year: 2001 },
    ],
    collections: [{ id: C1, user_id: ME, topic: "Venetian colour" }],
  });
  db.rpcs.match_my_papers = () => [
    { paper_id: P1, collection_id: C1, similarity: 0.71 },
    { paper_id: P1, collection_id: C1, similarity: 0.7 },
    { paper_id: P2, collection_id: C1, similarity: 0.1 },
  ];
  signIn(ME);
});

describe("semantic library search", () => {
  it("returns de-duplicated close matches above the threshold", async () => {
    const r = await call(semantic, "POST", "/api/library/semantic", { embedding: vec });
    expect(r.status).toBe(200);
    expect(r.body.matches).toEqual([{ paperId: P1, title: "Pigment trade in Venice", year: 1998, collectionId: C1, topic: "Venetian colour", similarity: 0.71 }]);
  });

  it("validates the embedding size", async () => {
    expect((await call(semantic, "POST", "/api/library/semantic", { embedding: [1, 2, 3] })).status).toBe(400);
  });

  it("is off when the flag is off", async () => {
    db.table("app_settings").push({ key: "flag_semantic_search", value: false });
    clearSettingsCache();
    expect((await call(semantic, "POST", "/api/library/semantic", { embedding: vec })).status).toBe(404);
  });

  it("needs sign-in", async () => {
    db.authUser = null;
    expect((await call(semantic, "POST", "/api/library/semantic", { embedding: vec })).status).toBe(401);
  });
});

describe("PWA", () => {
  const root = path.join(__dirname, "..");

  it("manifest is installable and its icons exist", () => {
    const m = manifest();
    expect(m).toMatchObject({ name: "Paperyth", display: "standalone", start_url: "/research/new" });
    const sizes = m.icons?.map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    expect(m.icons?.some((i) => i.purpose === "maskable")).toBe(true);
    for (const i of m.icons ?? []) expect(existsSync(path.join(root, "public", i.src))).toBe(true);
  });

  it("service worker never caches auth, admin or billing calls and falls back to /offline", () => {
    const sw = readFileSync(path.join(root, "public", "sw.js"), "utf8");
    expect(sw).toMatch(/NO_CACHE_API = \/\^\\\/api\\\/\(auth\|admin\|billing/);
    expect(sw).toContain('caches.match("/offline")');
    expect(sw).toContain('request.method !== "GET"');
    expect(sw).toContain("!res.redirected");
  });

  it("sign-out clears offline caches", () => {
    const route = readFileSync(path.join(root, "src", "app", "auth", "signout", "route.ts"), "utf8");
    expect(route).toContain(`"Clear-Site-Data", '"cache"'`);
  });
});

describe("writing progress", () => {
  it("counts partly-done steps so the bar moves while notes are written", async () => {
    const { writingPercent } = await import("@/features/research/progress");
    const step = (name: string, status: string, progress?: { done: number; total: number }) => ({ name, status, progress }) as never;
    const base = ["plan", "search", "rank", "curate"].map((n) => step(n, "done"));
    expect(writingPercent([...base, step("notes", "running", { done: 0, total: 18 }), step("outline", "pending"), step("sections", "pending"), step("finalize", "pending")], [])).toBe(0);
    expect(writingPercent([...base, step("notes", "running", { done: 9, total: 18 }), step("outline", "pending"), step("sections", "pending"), step("finalize", "pending")], [])).toBe(18);
    const secs = [{ status: "done" }, { status: "done" }, { status: "pending" }, { status: "pending" }];
    expect(writingPercent([...base, step("notes", "done"), step("outline", "done"), step("sections", "running"), step("finalize", "pending")], secs)).toBe(68);
    expect(writingPercent([...base, ...["notes", "outline", "sections", "finalize"].map((n) => step(n, "done"))], secs)).toBe(100);
  });
});
