import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { createAnnotationSchema } from "@/lib/validation/annotations";
import { HttpError } from "@/lib/errors";

type P = { sid: string };

async function ownSynthesis(supabase: Parameters<Parameters<typeof withUser>[0]>[0]["supabase"], sid: string) {
  const { data } = await supabase.from("syntheses").select("id").eq("id", sid).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "Synthesis not found");
}

export const GET = withUser<P>(async ({ supabase, params }) => {
  const sid = parseParams(params.sid, uuid);
  await ownSynthesis(supabase, sid);
  const { data } = await supabase.from("annotations").select("*").eq("synthesis_id", sid).order("created_at");
  return json({ annotations: data ?? [] });
});

export const POST = withUser<P>(async ({ req, supabase, user, params }) => {
  const sid = parseParams(params.sid, uuid);
  await ownSynthesis(supabase, sid);
  const body = await parseBody(req, createAnnotationSchema);
  if (body.anchor.to <= body.anchor.from) throw new HttpError(400, "invalid_anchor", "Select some text first");
  if (body.audio_url && !body.audio_url.startsWith(`${user.id}/`)) throw new HttpError(400, "invalid_audio");
  const { data, error } = await supabase
    .from("annotations")
    .insert({ synthesis_id: sid, user_id: user.id, kind: body.kind, anchor: body.anchor, body: body.body ?? null, audio_url: body.audio_url ?? null, color: body.color ?? null })
    .select("*")
    .single();
  if (error) throw error;
  return json({ annotation: data }, 201);
});
