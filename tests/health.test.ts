import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";
import { call } from "./helpers/request";
import { resetDb } from "./helpers/state";

describe("/api/health", () => {
  it("skips the DB without the secret", async () => {
    resetDb();
    const r = await call(GET as never, "GET", "/api/health");
    expect(r.body).toEqual({ ok: true, db: "skipped" });
  });
  it("pings the DB with the secret", async () => {
    resetDb({ app_settings: [{ key: "x", value: 1 }] });
    const r = await call(GET as never, "GET", "/api/health", undefined, {}, { "x-keepalive-secret": "keepalive-secret" });
    expect(r.body).toMatchObject({ ok: true, db: "ok" });
  });
});
