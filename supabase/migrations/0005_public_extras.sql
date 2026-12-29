-- Public pages: the author decides whether visitors can listen (voiced on the
-- visitor's device) and download a PDF. Both on by default.
alter table public.syntheses add column if not exists public_listen boolean not null default true;
alter table public.syntheses add column if not exists public_download boolean not null default true;

create or replace function public.get_public_synthesis(p_slug text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id,
    'slug', s.public_slug,
    'title', s.title,
    'doc', s.doc,
    'commentary', s.commentary,
    'commentary_position', s.commentary_position,
    'word_count', s.word_count,
    'published_at', s.published_at,
    'updated_at', s.updated_at,
    'topic', c.topic,
    'level', c.level,
    'year_from', c.year_from,
    'year_to', c.year_to,
    'tags', c.tags,
    'author', jsonb_build_object('display_name', p.display_name, 'username', p.username),
    'references', coalesce((
      select jsonb_agg(ref order by ref->>'alias') from (
        select jsonb_build_object(
          'alias', cp.alias,
          'paper_id', cp.paper_id,
          'is_abstract_only', cp.is_abstract_only,
          'is_uploaded', cp.document_id is not null,
          'title', coalesce(pa.title, d.title),
          'authors', case when pa.id is not null then pa.authors
                          else jsonb_build_array(jsonb_build_object('name', coalesce(d.authors, ''))) end,
          'year', coalesce(pa.year, d.year),
          'venue', pa.venue,
          'doi', pa.doi,
          'oa_url', pa.oa_url,
          'openalex_id', pa.openalex_id
        ) as ref
        from public.collection_papers cp
        left join public.papers pa on pa.id = cp.paper_id
        left join public.user_documents d on d.id = cp.document_id
        where cp.collection_id = s.collection_id and cp.status = 'kept'
      ) refs
    ), '[]'::jsonb),
    'listen', s.public_listen,
    'download', s.public_download,
    -- A podcast script the author already made (cached; visitors never trigger AI calls).
    'podcast', (
      select a.script
      from public.audio_assets a
      where a.owner_type = 'synthesis' and a.owner_id = s.id and a.mode = 'podcast' and a.script is not null
      order by a.created_at desc limit 1
    ),
    'audio', (
      select jsonb_build_object('storage_path', a.storage_path, 'chapters', a.chapters, 'mode', a.mode, 'duration_s', a.duration_s)
      from public.audio_assets a
      where a.owner_type = 'synthesis' and a.owner_id = s.id and a.storage_path is not null
      order by a.created_at desc limit 1
    )
  )
  from public.syntheses s
  join public.collections c on c.id = s.collection_id
  join public.profiles p on p.id = s.user_id
  where s.public_slug = p_slug and s.visibility = 'public' and coalesce(p.suspended, false) = false;
$$;
grant execute on function public.get_public_synthesis(text) to anon, authenticated;
