import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { z, ZodError, type ZodType } from "zod";
import { createClient, type ServerSupabase } from "@/lib/supabase/server";
import { HttpError, LimitReachedError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";

export type Profile = {
  id: string;
  email: string | null;
  display_name: string | null;
  username: string | null;
  role: "user" | "admin";
  suspended: boolean;
  default_level: "beginner" | "professional";
  default_length: "short" | "medium" | "long";
};

export type AuthedContext<P> = {
  req: NextRequest;
  supabase: ServerSupabase;
  user: { id: string; email: string | null; sessionId: string | null; aal: string | null };
  profile: Profile;
  params: P;
};

export function json<T>(data: T, init?: number | ResponseInit) {
  return NextResponse.json(data, typeof init === "number" ? { status: init } : init);
}

export async function errorResponse(err: unknown): Promise<Response> {
  if (err instanceof LimitReachedError) {
    const upgrade = await getSetting("payments_enabled").catch(() => false);
    return json({ error: err.code, message: err.message, ...err.details, upgrade }, 429);
  }
  if (err instanceof HttpError) {
    return json({ error: err.code, message: err.message, ...(err.details ?? {}) }, err.status);
  }
  if (err instanceof ZodError) {
    // A readable sentence for toasts ("email: Invalid email address"), plus every issue for forms.
    const first = err.issues[0];
    const where = first?.path.filter((p) => typeof p === "string" || typeof p === "number").join(".");
    const message = first ? `${where ? `${where}: ` : ""}${first.message}` : "Please check the form.";
    return json({ error: "invalid_request", message, issues: err.issues.map((i) => ({ path: i.path, message: i.message })) }, 400);
  }
  console.error("[api] unhandled", err);
  return json({ error: "server_error", message: "Something went wrong." }, 500);
}

export async function parseBody<S extends ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    const text = await req.text();
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "invalid_json", "Body must be JSON");
  }
  return schema.parse(raw);
}

export function parseParams<S extends ZodType>(raw: unknown, schema: S): z.infer<S> {
  const r = schema.safeParse(raw);
  if (!r.success) throw new HttpError(400, "invalid_params");
  return r.data;
}

/** Loads the signed-in user + profile or throws 401/403. */
export async function requireUser(supabase: ServerSupabase): Promise<{ user: AuthedContext<unknown>["user"]; profile: Profile }> {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as { sub?: string; email?: string; session_id?: string; aal?: string } | undefined;
  if (!claims?.sub) throw new HttpError(401, "unauthorized", "Sign in first");
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, display_name, username, role, suspended, default_level, default_length")
    .eq("id", claims.sub)
    .maybeSingle();
  if (!profile) throw new HttpError(403, "onboarding_required", "Finish signing up first");
  if ((profile as Profile).suspended) throw new HttpError(403, "suspended", "This account is suspended");
  return {
    user: { id: claims.sub, email: claims.email ?? null, sessionId: claims.session_id ?? null, aal: claims.aal ?? null },
    profile: profile as Profile,
  };
}

/**
 * Wraps an authenticated route handler: session, profile, suspension check and
 * error → JSON mapping. `params` is resolved from the Next.js route context.
 */
export function withUser<P = Record<string, never>>(
  handler: (ctx: AuthedContext<P>) => Promise<Response>,
) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      const supabase = await createClient();
      const { user, profile } = await requireUser(supabase);
      const params = context?.params ? await context.params : ({} as P);
      return await handler({ req, supabase, user, profile, params });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** Public (no auth) handler with the same error mapping. */
export function withErrors<P = Record<string, never>>(
  handler: (req: NextRequest, params: P) => Promise<Response>,
) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      return await handler(req, context?.params ? await context.params : ({} as P));
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export const uuid = z.string().uuid();
