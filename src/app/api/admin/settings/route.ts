import { json, parseBody } from "@/lib/api";
import { withAdmin } from "@/lib/admin/guard";
import { settingPatchSchema, settingSchemas } from "@/lib/validation/admin";
import { clearSettingsCache, getSettings, setSetting } from "@/lib/settings";
import { HttpError } from "@/lib/errors";

export const GET = withAdmin(async () => {
  clearSettingsCache();
  return json({ settings: await getSettings() });
});

/** One setting at a time, each validated with its own schema. */
export const PATCH = withAdmin(async ({ req, audit }) => {
  const { key, value } = await parseBody(req, settingPatchSchema);
  const parsed = settingSchemas[key].safeParse(value);
  if (!parsed.success) throw new HttpError(400, "invalid_value", `Invalid value for ${key}`);
  const before = (await getSettings())[key];
  await setSetting(key, parsed.data);
  clearSettingsCache();
  await audit("setting.changed", key, { from: before, to: parsed.data });
  return json({ ok: true, key, value: parsed.data });
});
