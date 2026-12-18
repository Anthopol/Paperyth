import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { updateAssetSchema } from "@/lib/validation/audio";
import { HttpError } from "@/lib/errors";

type P = { aid: string };

/** Saves the listening position. */
export const PATCH = withUser<P>(async ({ req, supabase, params }) => {
  const aid = parseParams(params.aid, uuid);
  const body = await parseBody(req, updateAssetSchema);
  const { data } = await supabase.from("audio_assets").update({ position_s: body.position_s }).eq("id", aid).select("id").maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "Recording not found");
  return json({ ok: true });
});

export const DELETE = withUser<P>(async ({ supabase, params }) => {
  const aid = parseParams(params.aid, uuid);
  const { data } = await supabase.from("audio_assets").select("id, storage_path").eq("id", aid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "Recording not found");
  const path = (data as { storage_path: string | null }).storage_path;
  if (path) await supabase.storage.from("audio").remove([path]);
  await supabase.from("audio_assets").delete().eq("id", aid);
  return json({ ok: true });
});
