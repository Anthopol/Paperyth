import { FakeSupabase } from "./fake-supabase";

/**
 * Shared test state. tests/setup.ts mocks the Supabase client modules so that
 * createClient() returns `state.user` (RLS-scoped in real life) and
 * createAdminClient() returns `state.admin`. By default both are the same
 * in-memory database; tests can split them.
 */
export const state: { admin: FakeSupabase; user: FakeSupabase } = (() => {
  const db = new FakeSupabase();
  return { admin: db, user: db };
})();

export function resetDb(seed?: Record<string, Record<string, unknown>[]>) {
  const db = new FakeSupabase(seed);
  state.admin = db;
  state.user = db;
  return db;
}

export function signIn(id = "user-1", extra: { email?: string; aal?: string; session_id?: string } = {}) {
  state.user.authUser = { id, email: extra.email ?? `${id}@example.com`, ...extra };
  if (!state.user.table("profiles").some((p) => p.id === id)) {
    state.user.table("profiles").push({
      id,
      email: extra.email ?? `${id}@example.com`,
      display_name: id,
      username: null,
      role: "user",
      suspended: false,
      default_level: "professional",
      default_length: "long",
    });
  }
}
