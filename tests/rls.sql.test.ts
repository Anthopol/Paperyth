import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static checks on the migration. The live RLS checks are manual (see
 * docs/PROGRESS.md → "RLS smoke test"), these make sure nobody removes them.
 */
const sql = readFileSync(path.join(__dirname, "../supabase/migrations/0001_init.sql"), "utf8");
const tables = [...sql.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]);

function policiesFor(table: string) {
  return [...sql.matchAll(new RegExp(`create policy \\w+ on public\\.${table} ([\\s\\S]*?);`, "g"))].map((m) => m[1]);
}

describe("row level security", () => {
  it("is enabled on every table", () => {
    expect(tables.length).toBeGreaterThan(30);
    for (const t of tables) expect(sql, `RLS on ${t}`).toContain(`alter table public.${t} enable row level security;`);
  });

  it("limits uploaded documents to their owner", () => {
    const p = policiesFor("user_documents");
    expect(p).toHaveLength(1);
    expect(p[0]).toContain("using (user_id = auth.uid())");
    expect(p[0]).toContain("with check (user_id = auth.uid())");
    expect(policiesFor("document_notes")[0]).toContain("user_id = auth.uid()");
  });

  it("keeps annotations and syntheses private to their owner", () => {
    const a = policiesFor("annotations");
    expect(a).toHaveLength(1);
    expect(a[0]).toContain("user_id = auth.uid()");
    expect(a[0]).toMatch(/with check \(user_id = auth\.uid\(\)/);
    expect(policiesFor("syntheses").join(" ")).toContain("user_id = auth.uid()");
  });

  it("runs library search and the map's similarity query as the caller (RLS applies)", () => {
    for (const fn of ["search_library", "similar_paper_pairs", "match_my_papers"]) {
      const body = sql.slice(sql.indexOf(`function public.${fn}`));
      expect(body.slice(0, 400), fn).toContain("security invoker");
    }
    expect(policiesFor("collections").join(" ")).toContain("user_id = auth.uid()");
  });

  it("has no policies on admin/config tables (service role only)", () => {
    for (const t of ["ai_providers", "app_settings", "invites", "waitlist", "audit_log", "email_codes", "admin_step_up", "recovery_codes", "email_log", "billing_events", "moderation_actions"]) {
      expect(policiesFor(t), t).toHaveLength(0);
    }
  });

  it("lets users change only safe profile columns", () => {
    expect(sql).toContain("revoke update on public.profiles from authenticated;");
    expect(sql).toMatch(/grant update \(display_name, username, bio, default_level, default_length\) on public\.profiles to authenticated;/);
  });

  it("never returns uploaded document text from the public RPC", () => {
    const fn = sql.slice(sql.indexOf("function public.get_public_synthesis"), sql.indexOf("-- Library search"));
    expect(fn).not.toMatch(/d\.text/);
    expect(fn).not.toMatch(/fulltext/);
    expect(fn).toContain("s.visibility = 'public'");
    expect(fn).toContain("coalesce(p.suspended, false) = false");
    for (const secret of ["annotations", "plain_text", "ai_original", "email", "'user_id'"]) expect(fn, secret).not.toContain(secret);
  });

  it("keeps the usage counter RPC server-only", () => {
    expect(sql).toContain("revoke all on function public.consume_usage(uuid, text, text, date, int, int) from public, anon, authenticated;");
  });
});
