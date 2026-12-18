import { z } from "zod";
import { json, parseBody, parseParams, uuid, withUser } from "@/lib/api";
import { loadCollection } from "@/lib/research/collection";
import { getSetting } from "@/lib/settings";
import { requireFeature } from "@/lib/entitlements";
import { FeatureDisabledError, HttpError } from "@/lib/errors";
import { slugify } from "@/lib/sharing/slug";

const bodySchema = z.object({ public: z.boolean() });

/** Publish or unpublish. Private by default; the slug is kept so re-publishing restores the same link. */
export const POST = withUser<{ id: string }>(async ({ req, supabase, user, params }) => {
  const id = parseParams(params.id, uuid);
  const body = await parseBody(req, bodySchema);
  await loadCollection(supabase, id);
  const { data } = await supabase.from("syntheses").select("id, title, visibility, public_slug, published_at").eq("collection_id", id).maybeSingle();
  if (!data) throw new HttpError(404, "not_found", "No synthesis yet");
  const syn = data as { id: string; title: string | null; visibility: string; public_slug: string | null; published_at: string | null };

  if (!body.public) {
    await supabase.from("syntheses").update({ visibility: "private" }).eq("id", syn.id);
    return json({ visibility: "private", slug: syn.public_slug });
  }

  if (!(await getSetting("flag_public_pages"))) throw new FeatureDisabledError("public_pages");
  await requireFeature(user, "public_pages");
  // Other users' slugs are invisible under RLS, so rely on the unique index: retry on a clash.
  const publishedAt = syn.published_at ?? new Date().toISOString();
  for (let i = 0; i < 4; i++) {
    const slug = syn.public_slug ?? slugify(syn.title ?? "synthesis");
    const { error } = await supabase.from("syntheses").update({ visibility: "public", public_slug: slug, published_at: publishedAt }).eq("id", syn.id);
    if (!error) return json({ visibility: "public", slug });
    if ((error as { code?: string }).code !== "23505" || syn.public_slug) throw error;
  }
  throw new HttpError(500, "slug_failed", "Couldn't create a link, try again");
});
