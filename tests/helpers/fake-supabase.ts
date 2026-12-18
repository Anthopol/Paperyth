/**
 * In-memory stand-in for the Supabase JS client, good enough for route and
 * logic tests: tables are arrays of rows, the query builder supports the
 * filters this codebase uses, and RPCs are registered per test.
 */
import { randomUUID } from "node:crypto";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null; count?: number | null };
type Filter = (r: Row) => boolean;

const IRREGULAR: Record<string, string> = { syntheses: "synthesis", quizzes: "quiz", papers: "paper" };
const singular = (t: string) => IRREGULAR[t] ?? t.replace(/s$/, "");

function likeToRegex(p: string) {
  return new RegExp("^" + p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$", "i");
}

/** Splits a PostgREST select string at top-level commas. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export class FakeSupabase {
  tables: Record<string, Row[]> = {};
  uniques: Record<string, string[][]> = {};
  rpcs: Record<string, (args: Record<string, unknown>) => unknown> = {};
  calls: { table: string; op: string; payload?: unknown }[] = [];
  authUser: { id: string; email?: string; aal?: string; session_id?: string } | null = null;
  deletedUsers: string[] = [];
  storageObjects: Record<string, { size: number }> = {};
  factors: { id: string; factor_type: string; status: string; friendly_name?: string }[] = [];

  constructor(seed?: Record<string, Row[]>) {
    if (seed) for (const [t, rows] of Object.entries(seed)) this.tables[t] = rows.map((r) => ({ ...r }));
  }

  table(name: string) {
    return (this.tables[name] ??= []);
  }

  from(name: string) {
    return new Query(this, name);
  }

  async rpc(name: string, args: Record<string, unknown> = {}): Promise<Result> {
    const fn = this.rpcs[name];
    if (!fn) return { data: null, error: { message: `rpc ${name} not registered` } };
    try {
      return { data: await fn(args), error: null };
    } catch (e) {
      return { data: null, error: { message: (e as Error).message } };
    }
  }

  auth = {
    getClaims: async () => ({
      data: this.authUser
        ? { claims: { sub: this.authUser.id, email: this.authUser.email, aal: this.authUser.aal ?? "aal1", session_id: this.authUser.session_id ?? "sess-1" } }
        : null,
      error: null,
    }),
    getUser: async () => ({ data: { user: this.authUser ? { id: this.authUser.id, email: this.authUser.email } : null }, error: null }),
    signOut: async () => ({ error: null }),
    admin: {
      deleteUser: async (id: string) => {
        this.deletedUsers.push(id);
        return { data: null, error: null };
      },
      mfa: {
        deleteFactor: async ({ id }: { userId: string; id: string }) => {
          this.factors = this.factors.filter((f) => f.id !== id);
          return { data: null, error: null };
        },
      },
    },
    mfa: {
      listFactors: async () => ({ data: { all: this.factors, totp: this.factors.filter((f) => f.factor_type === "totp") }, error: null }),
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: this.authUser?.aal ?? "aal1", nextLevel: this.authUser?.aal ?? "aal1" }, error: null }),
    },
  };

  storage = {
    from: (bucket: string) => ({
      upload: async (path: string, body: { size?: number; byteLength?: number }) => {
        this.storageObjects[`${bucket}/${path}`] = { size: body.size ?? body.byteLength ?? 0 };
        return { data: { path }, error: null };
      },
      remove: async (paths: string[]) => {
        paths.forEach((p) => delete this.storageObjects[`${bucket}/${p}`]);
        return { data: null, error: null };
      },
      createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.test/${bucket}/${path}?signed` }, error: null }),
    }),
  };

  /** Resolves embedded resources like `papers(*)` or `paper:papers(id,title)`. */
  embed(table: string, row: Row, spec: string): Row {
    const out: Row = { ...row };
    for (const part of splitTop(spec)) {
      const m = part.match(/^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/);
      if (!m) continue;
      const alias = m[1] ?? m[2];
      const target = m[2];
      const inner = m[3];
      const fk = `${singular(target)}_id`;
      if (fk in row) {
        const hit = this.table(target).find((r) => r.id === row[fk]) ?? null;
        out[alias] = hit ? this.embed(target, hit, inner) : null;
      } else {
        const back = `${singular(table)}_id`;
        out[alias] = this.table(target)
          .filter((r) => r[back] === row.id)
          .map((r) => this.embed(target, r, inner));
      }
    }
    return out;
  }
}

class Query implements PromiseLike<Result> {
  private filters: Filter[] = [];
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private payload: Row[] = [];
  private patch: Row = {};
  private selectSpec = "*";
  private wantCount = false;
  private head = false;
  private returning = false;
  private orders: { col: string; asc: boolean }[] = [];
  private lim: number | null = null;
  private offset = 0;
  private mode: "many" | "single" | "maybe" = "many";
  private conflict: string[] = ["id"];
  private ignoreDup = false;

  constructor(
    private db: FakeSupabase,
    private name: string,
  ) {}

  select(spec = "*", opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") {
      this.selectSpec = spec;
      this.wantCount = Boolean(opts?.count);
      this.head = Boolean(opts?.head);
    } else {
      this.returning = true;
      this.selectSpec = spec;
    }
    return this;
  }
  insert(rows: Row | Row[]) {
    this.op = "insert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    if (opts?.onConflict) this.conflict = opts.onConflict.split(",").map((s) => s.trim());
    this.ignoreDup = Boolean(opts?.ignoreDuplicates);
    return this;
  }
  update(patch: Row) {
    this.op = "update";
    this.patch = patch;
    return this;
  }
  delete() {
    this.op = "delete";
    return this;
  }
  eq(c: string, v: unknown) {
    this.filters.push((r) => r[c] === v);
    return this;
  }
  neq(c: string, v: unknown) {
    this.filters.push((r) => r[c] !== v);
    return this;
  }
  in(c: string, vs: unknown[]) {
    this.filters.push((r) => vs.includes(r[c]));
    return this;
  }
  is(c: string, v: null | boolean) {
    this.filters.push((r) => (v === null ? r[c] === null || r[c] === undefined : r[c] === v));
    return this;
  }
  not(c: string, op: string, v: unknown) {
    if (op === "is") this.filters.push((r) => !(v === null ? r[c] === null || r[c] === undefined : r[c] === v));
    else if (op === "eq") this.filters.push((r) => r[c] !== v);
    return this;
  }
  gte(c: string, v: string | number) {
    this.filters.push((r) => (r[c] as string | number) >= v);
    return this;
  }
  gt(c: string, v: string | number) {
    this.filters.push((r) => (r[c] as string | number) > v);
    return this;
  }
  lte(c: string, v: string | number) {
    this.filters.push((r) => (r[c] as string | number) <= v);
    return this;
  }
  lt(c: string, v: string | number) {
    this.filters.push((r) => (r[c] as string | number) < v);
    return this;
  }
  ilike(c: string, p: string) {
    const re = likeToRegex(p);
    this.filters.push((r) => typeof r[c] === "string" && re.test(r[c] as string));
    return this;
  }
  contains(c: string, vs: unknown[]) {
    this.filters.push((r) => Array.isArray(r[c]) && vs.every((v) => (r[c] as unknown[]).includes(v)));
    return this;
  }
  or() {
    return this; // not modelled; tests avoid relying on it
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  range(from: number, to: number) {
    this.offset = from;
    this.lim = to - from + 1;
    return this;
  }
  single() {
    this.mode = "single";
    return this;
  }
  maybeSingle() {
    this.mode = "maybe";
    return this;
  }

  private matches(r: Row) {
    return this.filters.every((f) => f(r));
  }

  private violatesUnique(row: Row, ignore?: Row): boolean {
    const t = this.db.table(this.name);
    for (const cols of this.db.uniques[this.name] ?? []) {
      if (cols.some((c) => row[c] === null || row[c] === undefined)) continue;
      if (t.some((r) => r !== ignore && cols.every((c) => r[c] === row[c]))) return true;
    }
    return false;
  }

  private shape(rows: Row[]): Result {
    let out = rows.map((r) => (this.selectSpec.includes("(") ? this.db.embed(this.name, r, this.selectSpec) : { ...r }));
    for (const o of [...this.orders].reverse()) {
      out = out.sort((a, b) => {
        const av = a[o.col] as string | number | null;
        const bv = b[o.col] as string | number | null;
        if (av === bv) return 0;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        return (av < bv ? -1 : 1) * (o.asc ? 1 : -1);
      });
    }
    const count = out.length;
    if (this.offset) out = out.slice(this.offset);
    if (this.lim !== null) out = out.slice(0, this.lim);
    if (this.mode === "single") {
      if (out.length !== 1) return { data: null, error: { message: "expected one row", code: "PGRST116" } };
      return { data: out[0], error: null };
    }
    if (this.mode === "maybe") return { data: out[0] ?? null, error: null };
    return { data: this.head ? null : out, error: null, count: this.wantCount ? count : null };
  }

  private run(): Result {
    const t = this.db.table(this.name);
    this.db.calls.push({ table: this.name, op: this.op, payload: this.op === "update" ? this.patch : this.payload });
    const now = new Date().toISOString();
    switch (this.op) {
      case "select":
        return this.shape(t.filter((r) => this.matches(r)));
      case "insert": {
        const added: Row[] = [];
        for (const p of this.payload) {
          const row: Row = { id: randomUUID(), created_at: now, ...p };
          if (this.violatesUnique(row)) return { data: null, error: { message: "duplicate key value", code: "23505" } };
          t.push(row);
          added.push(row);
        }
        return this.returning || this.mode !== "many" ? this.shape(added) : { data: null, error: null };
      }
      case "upsert": {
        const out: Row[] = [];
        for (const p of this.payload) {
          const existing = t.find((r) => this.conflict.every((c) => r[c] === p[c]));
          if (existing) {
            if (!this.ignoreDup) Object.assign(existing, p);
            out.push(existing);
          } else {
            const row: Row = { id: randomUUID(), created_at: now, ...p };
            t.push(row);
            out.push(row);
          }
        }
        return this.returning || this.mode !== "many" ? this.shape(out) : { data: null, error: null };
      }
      case "update": {
        const hit = t.filter((r) => this.matches(r));
        for (const r of hit) {
          const next = { ...r, ...this.patch };
          if (this.violatesUnique(next, r)) return { data: null, error: { message: "duplicate key value", code: "23505" } };
          Object.assign(r, this.patch);
        }
        return this.returning || this.mode !== "many" ? this.shape(hit) : { data: null, error: null, count: hit.length };
      }
      case "delete": {
        const keep = t.filter((r) => !this.matches(r));
        const removed = t.filter((r) => this.matches(r));
        this.db.tables[this.name] = keep;
        return this.returning ? this.shape(removed) : { data: null, error: null };
      }
    }
  }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve()
      .then(() => this.run())
      .then(ok, bad);
  }
}
