import { beforeEach, describe, expect, it } from "vitest";
import { POST as publish } from "@/app/api/research/[id]/publish/route";
import { toPublic } from "@/lib/sharing/public";
import { slugify } from "@/lib/sharing/slug";
import { clearSettingsCache } from "@/lib/settings";
import { resetDb, signIn } from "./helpers/state";
import { installEntitlements } from "./helpers/consume";
import { call } from "./helpers/request";
import type { FakeSupabase } from "./helpers/fake-supabase";

const CID = "11111111-1111-4111-8111-111111111111";
const SID = "22222222-2222-4222-8222-222222222222";
const URL_ = `http://localhost:3000/api/research/${CID}/publish`;
let db: FakeSupabase;

beforeEach(() => {
  clearSettingsCache();
  db = resetDb({
    collections: [{ id: CID, user_id: "user-1", topic: "Benin", tags: [] }],
    syntheses: [{ id: SID, collection_id: CID, user_id: "user-1", title: "Returning the Benin Bronzes!", visibility: "private", public_slug: null, published_at: null }],
    app_settings: [],
  });
  signIn();
  installEntitlements(db);
});

describe("publishing", () => {
  it("is private by default and publishes with a readable slug", async () => {
    expect(db.table("syntheses")[0].visibility).toBe("private");
    const r = await call(publish, "POST", URL_, { public: true }, { id: CID });
    expect(r.status).toBe(200);
    expect(r.body.slug).toMatch(/^returning-the-benin-bronzes-[a-z0-9]{6}$/);
    expect(db.table("syntheses")[0]).toMatchObject({ visibility: "public", public_slug: r.body.slug });
    expect(db.table("syntheses")[0].published_at).toBeTruthy();
  });

  it("unpublishes but keeps the slug for re-publishing", async () => {
    const a = await call(publish, "POST", URL_, { public: true }, { id: CID });
    await call(publish, "POST", URL_, { public: false }, { id: CID });
    expect(db.table("syntheses")[0].visibility).toBe("private");
    const b = await call(publish, "POST", URL_, { public: true }, { id: CID });
    expect(b.body.slug).toBe(a.body.slug);
  });

  it("refuses when public pages are off for the plan or switched off", async () => {
    db.table("user_plans")[0].overrides = { public_pages: false };
    expect((await call(publish, "POST", URL_, { public: true }, { id: CID })).status).toBe(403);
    db.table("user_plans")[0].overrides = {};
    db.table("app_settings").push({ key: "flag_public_pages", value: false });
    clearSettingsCache();
    expect((await call(publish, "POST", URL_, { public: true }, { id: CID })).status).toBe(403);
    expect(db.table("syntheses")[0].visibility).toBe("private");
  });

  it("makes safe slugs", () => {
    expect(slugify("Ça va? Ëlite — art & <script>", () => "abc123")).toBe("ca-va-elite-art-script-abc123");
    expect(slugify("!!!", () => "x")).toBe("synthesis-x");
  });
});

describe("public payload", () => {
  const raw = {
    id: SID,
    slug: "s-abc",
    title: "T",
    doc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Claim " },
            { type: "citation", attrs: { alias: "P1", paperId: "secret-paper-id", label: "x" } },
            { type: "citation", attrs: { alias: "P9", label: "Invented (2020)" } },
          ],
        },
      ],
    },
    commentary: null,
    commentary_position: "bottom",
    author: { display_name: "Francis", username: "f" },
    references: [
      { alias: "P1", paper_id: "p1", is_abstract_only: true, is_uploaded: false, title: "Looted", authors: [{ name: "Tunde Adeyemi" }], year: 2019, doi: "10.1/x", oa_url: null },
      { alias: "P2", paper_id: null, is_uploaded: true, title: "My notes.pdf", authors: [{ name: "Me" }], year: 2024, doi: "10.2/leak", venue: "Leak", oa_url: "https://leak", text: "FULL PRIVATE TEXT" },
    ],
    audio: null,
    user_id: "user-1",
    plain_text: "private plain text",
  };

  it("keeps only public fields and never uploaded text or links", () => {
    const p = toPublic(raw)!;
    const json = JSON.stringify(p);
    expect(json).not.toContain("FULL PRIVATE TEXT");
    expect(json).not.toContain("private plain text");
    expect(json).not.toContain("user-1");
    expect(json).not.toContain("leak");
    expect(p.references[1]).toMatchObject({ uploaded: true, doi: null, url: null, venue: null });
    expect(p.references[0]).toMatchObject({ url: "https://doi.org/10.1/x", abstractOnly: true });
  });

  it("drops citations to papers that aren't listed and rewrites the rest", () => {
    const p = toPublic(raw)!;
    const cites = p.doc.content![0].content!.filter((n) => n.type === "citation");
    expect(cites).toHaveLength(1);
    expect(cites[0].attrs).toMatchObject({ alias: "P1", label: "Adeyemi (2019)", paperId: null });
  });

  it("returns nothing for a missing or private synthesis (the RPC returns null)", () => {
    expect(toPublic(null)).toBeNull();
    expect(toPublic({})).toBeNull();
  });
});
