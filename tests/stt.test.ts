import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/stt/route";
import { setServerSTT, MAX_UPLOAD_BYTES } from "@/lib/stt";
import { resetDb, signIn } from "./helpers/state";
import { installEntitlements } from "./helpers/consume";
import type { FakeSupabase } from "./helpers/fake-supabase";

let db: FakeSupabase;
let calls: { size: number; language?: string }[] = [];

function sttReq(audio: Blob | null, extra: Record<string, string> = {}) {
  const form = new FormData();
  if (audio) form.append("audio", audio, "speech.webm");
  for (const [k, v] of Object.entries(extra)) form.append(k, v);
  return new NextRequest("http://localhost:3000/api/stt", { method: "POST", body: form });
}
async function run(r: NextRequest) {
  const res = await POST(r, { params: Promise.resolve({}) });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  db = resetDb();
  signIn();
  installEntitlements(db);
  calls = [];
  setServerSTT({
    id: "fake-whisper",
    runsOn: "server",
    async transcribe(audio, opts) {
      calls.push({ size: audio.size, language: opts?.language });
      return "hello world";
    },
  });
});
afterEach(() => setServerSTT(undefined));

describe("/api/stt", () => {
  it("transcribes audio and counts one AI request", async () => {
    const r = await run(sttReq(new Blob([new Uint8Array(1000)], { type: "audio/webm" }), { language: "en" }));
    expect(r.status).toBe(200);
    expect(r.body.text).toBe("hello world");
    expect(calls).toEqual([{ size: 1000, language: "en" }]);
    expect(db.table("usage_counters").find((u) => u.key === "ai_requests_per_day")?.used).toBe(1);
  });

  it("rejects a missing or empty file", async () => {
    expect((await run(sttReq(null))).status).toBe(400);
    expect((await run(sttReq(new Blob([], { type: "audio/webm" })))).status).toBe(400);
  });

  it("rejects files over the size limit before transcribing", async () => {
    const r = await run(sttReq(new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], { type: "audio/webm" })));
    expect(r.status).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it("rejects non-audio files and bad language codes", async () => {
    expect((await run(sttReq(new Blob(["x"], { type: "text/plain" })))).status).toBe(415);
    expect((await run(sttReq(new Blob(["x"], { type: "audio/ogg" }), { language: "english" }))).status).toBe(400);
  });

  it("stops when the daily AI allowance is used up", async () => {
    db.table("user_plans")[0].overrides = { ai_requests_per_day: 0 };
    const r = await run(sttReq(new Blob(["x"], { type: "audio/webm" })));
    expect(r.status).toBe(429);
    expect(calls).toHaveLength(0);
  });

  it("maps a provider 429 to quota_exhausted", async () => {
    setServerSTT({ id: "w", runsOn: "server", transcribe: async () => Promise.reject(Object.assign(new Error("rate"), { status: 429 })) });
    const r = await run(sttReq(new Blob(["x"], { type: "audio/webm" })));
    expect(r.status).toBe(429);
    expect(r.body.error).toBe("quota_exhausted");
  });

  it("says when server transcription isn't configured", async () => {
    setServerSTT(null);
    expect((await run(sttReq(new Blob(["x"], { type: "audio/webm" })))).status).toBe(503);
  });

  it("requires sign-in", async () => {
    db.authUser = null;
    expect((await run(sttReq(new Blob(["x"], { type: "audio/webm" })))).status).toBe(401);
  });
});
