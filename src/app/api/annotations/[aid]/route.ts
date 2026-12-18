import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { updateAnnotationSchema } from "@/lib/validation/annotations";
import { HttpError } from "@/lib/errors";

type P = { aid: string };

export const PATCH = withUser<P>(async ({ req, supabase, params }) => {
  const aid = parseParams(params.aid, uuid);
  const body = await parseBody(req, updateAnnotationSchema);
  const { data, error } = await supabase.from("annotations").update(body).eq("id", aid).select("*").maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, "not_found", "Annotation not found");
  return json({ annotation: data });
});

export const DELETE = withUser<P>(async ({ supabase, params }) => {
  const aid = parseParams(params.aid, uuid);
  const { data } = await supabase.from("annotations").select("id, audio_url").eq("id", aid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "Annotation not found");
  const audio = (data as { audio_url: string | null }).audio_url;
  if (audio) await supabase.storage.from("audio").remove([audio]);
  await supabase.from("annotations").delete().eq("id", aid);
  return json({ ok: true });
});
