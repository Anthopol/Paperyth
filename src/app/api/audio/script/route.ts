import { json, parseBody, withUser } from "@/lib/api";
import { scriptSchema } from "@/lib/validation/audio";
import { loadAudioSource } from "@/lib/audio/source";
import { chapterText, type Segment } from "@/lib/audio/narration";
import { requireFeature } from "@/lib/entitlements";
import { getSetting } from "@/lib/settings";
import { aiForUser } from "@/lib/llm/user-call";
import { podcastPrompt, podcastSchema } from "@/lib/llm/prompts/podcast";
import { FeatureDisabledError, HttpError } from "@/lib/errors";

export const maxDuration = 60;

type PodcastCache = { version: string; chapters: (Segment[] | null)[] };

/**
 * Narrator: the whole script at once, rule-based (no AI).
 * Podcast: one chapter per call (AI), cached per synthesis version so a replay costs nothing.
 */
export const POST = withUser(async ({ req, supabase, user }) => {
  const body = await parseBody(req, scriptSchema);
  const src = await loadAudioSource(supabase, body.ownerType, body.ownerId);
  if (body.mode === "narrator") return json({ mode: "narrator", title: src.title, version: src.version, chapters: src.chapters });

  if (!(await getSetting("flag_podcast_mode"))) throw new FeatureDisabledError("podcast_mode");
  await requireFeature(user, "podcast_mode");

  const { data: row } = await supabase
    .from("audio_assets")
    .select("id, script")
    .eq("owner_type", body.ownerType)
    .eq("owner_id", body.ownerId)
    .eq("mode", "podcast")
    .is("storage_path", null)
    .maybeSingle();
  const draft = row as { id: string; script: PodcastCache | null } | null;
  let cache: PodcastCache = draft?.script?.version === src.version ? draft.script : { version: src.version, chapters: src.chapters.map(() => null) };

  const headings = src.chapters.map((c) => c.heading);
  if (body.chapter === undefined) return json({ mode: "podcast", title: src.title, version: src.version, headings, chapters: cache.chapters });
  if (body.chapter >= src.chapters.length) throw new HttpError(400, "bad_chapter", "No such chapter");

  const cached = cache.chapters[body.chapter];
  if (cached) return json({ mode: "podcast", version: src.version, chapter: body.chapter, heading: headings[body.chapter], lines: cached });

  const r = await aiForUser(user.id, {
    task: "podcast",
    messages: podcastPrompt({ synthesisText: `${headings[body.chapter]}\n\n${chapterText(src.chapters[body.chapter])}` }),
    schema: podcastSchema,
    maxTokens: 3000,
  });
  const lines: Segment[] = r.data.chapters.flatMap((c) => c.lines).map((l) => ({ speaker: l.speaker, text: l.text.trim() })).filter((l) => l.text);
  if (!lines.length) throw new HttpError(502, "ai_failed", "The AI returned an empty script");

  cache = { ...cache, chapters: cache.chapters.map((c, i) => (i === body.chapter ? lines : c)) };
  if (draft) await supabase.from("audio_assets").update({ script: cache }).eq("id", draft.id);
  else await supabase.from("audio_assets").insert({ user_id: user.id, owner_type: body.ownerType, owner_id: body.ownerId, mode: "podcast", voice: null, script: cache, storage_path: null, size_bytes: 0 });

  return json({ mode: "podcast", version: src.version, chapter: body.chapter, heading: headings[body.chapter], lines });
});
