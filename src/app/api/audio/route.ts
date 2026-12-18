import { json, parseBody, withUser } from "@/lib/api";
import { createAssetSchema, ownerSchema } from "@/lib/validation/audio";
import { limit } from "@/lib/entitlements";
import { HttpError } from "@/lib/errors";
import { MB, storageUsed } from "@/lib/audio/storage";


/** Saved recordings for a synthesis or paper, plus the user's cloud audio usage. */
export const GET = withUser(async ({ req, supabase, user }) => {
  const q = ownerSchema.parse({ ownerType: req.nextUrl.searchParams.get("ownerType"), ownerId: req.nextUrl.searchParams.get("ownerId") });
  const [{ data }, used, max] = await Promise.all([
    supabase
      .from("audio_assets")
      .select("id, mode, voice, chapters, storage_path, size_bytes, duration_s, position_s, created_at")
      .eq("owner_type", q.ownerType)
      .eq("owner_id", q.ownerId)
      .not("storage_path", "is", null)
      .order("created_at", { ascending: false }),
    storageUsed(supabase, user.id),
    limit(user, "cloud_audio_mb"),
  ]);
  return json({ assets: data ?? [], usage: { usedBytes: used, limitBytes: max < 0 ? null : max * MB } });
});

/**
 * Reserves a recording before the browser uploads the MP3 to Storage
 * (audio/{user}/{id}.mp3). Checks the plan's cloud audio allowance first.
 */
export const POST = withUser(async ({ req, supabase, user }) => {
  const body = await parseBody(req, createAssetSchema);
  if (body.ownerType === "synthesis") {
    const { data } = await supabase.from("syntheses").select("id").eq("id", body.ownerId).maybeSingle();
    if (!data) throw new HttpError(404, "not_found", "Synthesis not found");
  } else {
    const { data } = await supabase.from("papers").select("id").eq("id", body.ownerId).maybeSingle();
    if (!data) throw new HttpError(404, "not_found", "Paper not found");
  }
  const max = await limit(user, "cloud_audio_mb");
  if (max >= 0) {
    const used = await storageUsed(supabase, user.id);
    if (used + body.size_bytes > max * MB) {
      throw new HttpError(409, "storage_full", `Your cloud audio space is full (${(used / MB).toFixed(1)} of ${max} MB). Delete an older recording first.`, {
        usedBytes: used,
        limitBytes: max * MB,
      });
    }
  }
  const id = crypto.randomUUID();
  const path = `${user.id}/${id}.mp3`;
  const { data, error } = await supabase
    .from("audio_assets")
    .insert({ id, user_id: user.id, owner_type: body.ownerType, owner_id: body.ownerId, mode: body.mode, voice: body.voice, chapters: body.chapters, storage_path: path, size_bytes: body.size_bytes, duration_s: body.duration_s })
    .select("id, storage_path")
    .single();
  if (error) throw error;
  return json({ asset: data, uploadPath: path }, 201);
});
