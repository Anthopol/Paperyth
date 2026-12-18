import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { HttpError } from "@/lib/errors";

export const CODE_MINUTES = 10;
export const MAX_ATTEMPTS = 5;
export const STEP_UP_MINUTES = 15;
/** At most this many codes per user in RATE_WINDOW_MIN, and one per RESEND_SECONDS. */
export const RATE_MAX = 3;
export const RATE_WINDOW_MIN = 15;
export const RESEND_SECONDS = 60;

export function hashCode(userId: string, purpose: string, code: string) {
  return createHmac("sha256", env.codeSecret()).update(`${userId}:${purpose}:${code.trim().toUpperCase()}`).digest("hex");
}

function same(a: string, b: string) {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Creates a 6-digit code (hashed at rest). Returns the plain code for the email only. */
export async function issueEmailCode(db: SupabaseClient, userId: string, purpose: string, now = new Date()): Promise<string> {
  const since = new Date(now.getTime() - RATE_WINDOW_MIN * 60_000).toISOString();
  const { data: recent } = await db.from("email_codes").select("created_at").eq("user_id", userId).eq("purpose", purpose).gte("created_at", since).order("created_at", { ascending: false });
  const rows = (recent ?? []) as { created_at: string }[];
  if (rows.length >= RATE_MAX) throw new HttpError(429, "rate_limited", `Too many codes. Try again in ${RATE_WINDOW_MIN} minutes.`);
  if (rows[0] && now.getTime() - new Date(rows[0].created_at).getTime() < RESEND_SECONDS * 1000) throw new HttpError(429, "rate_limited", "Wait a minute before asking for another code.");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  // older unused codes stop working when a new one is issued
  await db.from("email_codes").update({ used_at: now.toISOString() }).eq("user_id", userId).eq("purpose", purpose).is("used_at", null);
  const { error } = await db.from("email_codes").insert({
    user_id: userId,
    purpose,
    code_hash: hashCode(userId, purpose, code),
    attempts: 0,
    expires_at: new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString(),
    created_at: now.toISOString(),
  });
  if (error) throw error;
  return code;
}

/** Checks a code: single use, expires, locks after MAX_ATTEMPTS wrong tries. */
export async function verifyEmailCode(db: SupabaseClient, userId: string, purpose: string, code: string, now = new Date()) {
  const { data } = await db.from("email_codes").select("id, code_hash, attempts, expires_at, used_at").eq("user_id", userId).eq("purpose", purpose).is("used_at", null).order("created_at", { ascending: false }).limit(1);
  const row = (data ?? [])[0] as { id: string; code_hash: string; attempts: number; expires_at: string } | undefined;
  if (!row) throw new HttpError(400, "no_code", "Ask for a new code");
  if (new Date(row.expires_at).getTime() <= now.getTime()) throw new HttpError(400, "code_expired", "That code expired. Ask for a new one.");
  const tried = row.attempts ?? 0;
  if (tried >= MAX_ATTEMPTS) throw new HttpError(429, "code_locked", "Too many wrong tries. Ask for a new code.");
  if (!/^\d{6}$/.test(code.trim()) || !same(row.code_hash, hashCode(userId, purpose, code))) {
    const attempts = tried + 1;
    await db.from("email_codes").update({ attempts }).eq("id", row.id);
    if (attempts >= MAX_ATTEMPTS) throw new HttpError(429, "code_locked", "Too many wrong tries. Ask for a new code.");
    throw new HttpError(400, "code_wrong", `Wrong code. ${MAX_ATTEMPTS - attempts} tries left.`);
  }
  await db.from("email_codes").update({ used_at: now.toISOString() }).eq("id", row.id);
}

/** Server-side step-up bound to this session (accepted by the admin guard for 15 minutes). */
export async function grantStepUp(db: SupabaseClient, userId: string, sessionId: string, method: "email_code" | "recovery_code", now = new Date()) {
  const { error } = await db.from("admin_step_up").insert({ user_id: userId, session_id: sessionId, method, expires_at: new Date(now.getTime() + STEP_UP_MINUTES * 60_000).toISOString() });
  if (error) throw error;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newRecoveryCode() {
  const part = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(0, ALPHABET.length)]).join("");
  return `${part()}-${part()}`;
}

/** Replaces the user's recovery codes; returns the plain codes once. */
export async function regenerateRecoveryCodes(db: SupabaseClient, userId: string, n = 10): Promise<string[]> {
  const codes = Array.from({ length: n }, newRecoveryCode);
  await db.from("recovery_codes").delete().eq("user_id", userId);
  const { error } = await db.from("recovery_codes").insert(codes.map((c) => ({ user_id: userId, code_hash: hashCode(userId, "recovery", c) })));
  if (error) throw error;
  return codes;
}

/** Uses one recovery code (single use). */
export async function useRecoveryCode(db: SupabaseClient, userId: string, code: string, now = new Date()) {
  const clean = code.trim().toUpperCase().replace(/\s+/g, "");
  const normal = /^[A-Z0-9]{10}$/.test(clean) ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
  const { data } = await db.from("recovery_codes").select("id").eq("user_id", userId).eq("code_hash", hashCode(userId, "recovery", normal)).is("used_at", null).maybeSingle();
  if (!data) throw new HttpError(400, "code_wrong", "That recovery code isn't valid or was already used");
  await db.from("recovery_codes").update({ used_at: now.toISOString() }).eq("id", (data as { id: string }).id);
}
