-- Paperyth — initial schema
-- Run with the Supabase CLI (`supabase db push`) or paste into the SQL editor.
-- Every user-owned table has Row Level Security. Billing, plan, admin and config
-- tables are written only by server code using the service role.

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ───────────────────────────── helpers ─────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ───────────────────────────── profiles ─────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  username text unique,
  bio text,
  role text not null default 'user' check (role in ('user', 'admin')),
  suspended boolean not null default false,
  default_level text not null default 'professional' check (default_level in ('beginner', 'professional')),
  default_length text not null default 'long' check (default_length in ('short', 'medium', 'long')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- ───────────────────────── plans, limits, payments ─────────────────────────
create table public.plans (
  id text primary key,
  name text not null,
  description text,
  entitlements jsonb not null default '{}'::jsonb,
  is_public boolean not null default true,
  sort int not null default 0,
  active boolean not null default true
);

create table public.plan_prices (
  id uuid primary key default gen_random_uuid(),
  plan_id text not null references public.plans (id) on delete cascade,
  gateway text not null,
  currency text not null,
  interval text not null check (interval in ('month', 'year')),
  amount_minor int not null check (amount_minor >= 0),
  gateway_plan_code text,
  active boolean not null default true
);

create table public.user_plans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_id text not null default 'free' references public.plans (id),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  current_period_end timestamptz,
  overrides jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create trigger user_plans_touch before update on public.user_plans
  for each row execute function public.touch_updated_at();

create table public.usage_counters (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null,
  period text not null check (period in ('day', 'month')),
  period_start date not null,
  used int not null default 0,
  primary key (user_id, key, period, period_start)
);

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  gateway text not null,
  gateway_subscription_id text,
  gateway_customer_id text,
  plan_price_id uuid references public.plan_prices (id),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled', 'incomplete')),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  past_due_since timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gateway, gateway_subscription_id)
);
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function public.touch_updated_at();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  gateway text not null,
  reference text unique not null,
  amount_minor int,
  currency text,
  status text not null,
  plan_price_id uuid references public.plan_prices (id),
  raw jsonb,
  created_at timestamptz not null default now()
);

create table public.billing_events (
  id uuid primary key default gen_random_uuid(),
  gateway text not null,
  event_id text not null,
  type text not null,
  payload jsonb not null,
  status text not null default 'received',
  error text,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (gateway, event_id)
);

-- ───────────────────────────── admin and config ─────────────────────────────
create table public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  provider text not null,                 -- groq | gemini | openrouter | anthropic | openai …
  model text,                             -- null = use the env var default
  tasks text[] not null default '{}',     -- empty = all tasks
  priority int not null default 100,      -- lower = tried first
  enabled boolean not null default true,
  is_paid boolean not null default false,
  rpm int, rpd int, tpm int,
  cost_in_per_m numeric not null default 0,
  cost_out_per_m numeric not null default 0,
  tiers text[] not null default '{free_only,paid_first}',
  updated_at timestamptz not null default now()
);
create trigger ai_providers_touch before update on public.ai_providers
  for each row execute function public.touch_updated_at();

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
create trigger app_settings_touch before update on public.app_settings
  for each row execute function public.touch_updated_at();

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  email text,
  code text unique not null,
  invited_by uuid references auth.users (id) on delete set null,
  used_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);

create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  note text,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigserial primary key,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null,
  target text,
  details jsonb,
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.email_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.admin_step_up (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id text not null,
  method text not null default 'email_code',
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- Recovery codes are our own (Supabase's are not yet available to projects).
create table public.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.email_log (
  id bigserial primary key,
  to_email text not null,
  template text not null,
  status text not null,
  error text,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── research ─────────────────────────────
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic text not null,
  thesis text,
  year_from int,
  year_to int,
  level text not null default 'professional' check (level in ('beginner', 'professional')),
  length text not null default 'long' check (length in ('short', 'medium', 'long')),
  plan jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'discovering', 'curating', 'writing', 'ready', 'paused', 'error')),
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_opened_at timestamptz
);
create trigger collections_touch before update on public.collections
  for each row execute function public.touch_updated_at();

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null unique references public.collections (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  steps jsonb not null default '[]'::jsonb,
  current_step text,
  status text not null default 'pending' check (status in ('pending', 'running', 'paused', 'done', 'error')),
  paused_until timestamptz,
  error text,
  updated_at timestamptz not null default now()
);
create trigger jobs_touch before update on public.jobs
  for each row execute function public.touch_updated_at();

create table public.papers (
  id uuid primary key default gen_random_uuid(),
  openalex_id text unique,
  doi text,
  title text not null,
  authors jsonb not null default '[]'::jsonb,   -- [{name}]
  year int,
  venue text,
  abstract text,
  cited_by_count int not null default 0,
  referenced_works text[] not null default '{}',
  oa_url text,
  core_id text,
  has_fulltext boolean not null default false,
  fulltext text,
  embedding vector(384),
  source text not null default 'openalex',
  created_at timestamptz not null default now()
);

create table public.user_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  authors text,
  year int,
  text text not null,
  embedding vector(384),
  created_at timestamptz not null default now()
);

create table public.collection_papers (
  collection_id uuid not null references public.collections (id) on delete cascade,
  paper_id uuid references public.papers (id) on delete cascade,
  document_id uuid references public.user_documents (id) on delete cascade,
  alias text not null,
  status text not null default 'proposed' check (status in ('candidate', 'proposed', 'kept', 'removed')),
  reason text,
  score real,
  is_cornerstone boolean not null default false,
  is_abstract_only boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (collection_id, alias),
  check ((paper_id is not null) <> (document_id is not null))
);
create unique index collection_papers_paper on public.collection_papers (collection_id, paper_id) where paper_id is not null;
create unique index collection_papers_doc on public.collection_papers (collection_id, document_id) where document_id is not null;

create table public.paper_notes (
  paper_id uuid primary key references public.papers (id) on delete cascade,
  note jsonb not null,
  model text,
  created_at timestamptz not null default now()
);

create table public.document_notes (
  document_id uuid primary key references public.user_documents (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  note jsonb not null,
  created_at timestamptz not null default now()
);

create table public.syntheses (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null unique references public.collections (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text,
  outline jsonb,
  sections jsonb not null default '[]'::jsonb,
  ai_original jsonb,
  doc jsonb,
  plain_text text,
  commentary jsonb,
  commentary_text text,
  commentary_position text not null default 'top' check (commentary_position in ('top', 'bottom')),
  validation_report jsonb,
  word_count int not null default 0,
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  public_slug text unique,
  published_at timestamptz,
  search tsvector,
  updated_at timestamptz not null default now()
);

create or replace function public.syntheses_search_refresh() returns trigger
language plpgsql security definer set search_path = public as $$
declare t text[];
begin
  select tags into t from public.collections where id = new.collection_id;
  new.search :=
    setweight(to_tsvector('english', coalesce(new.title, '')), 'A') ||
    setweight(to_tsvector('english', array_to_string(coalesce(t, '{}'), ' ')), 'A') ||
    setweight(to_tsvector('english', coalesce(new.commentary_text, '')), 'B') ||
    setweight(to_tsvector('english', left(coalesce(new.plain_text, ''), 200000)), 'C');
  new.updated_at := now();
  return new;
end $$;
create trigger syntheses_search before insert or update on public.syntheses
  for each row execute function public.syntheses_search_refresh();

-- Re-index a synthesis when its collection's tags change.
create or replace function public.collections_tags_reindex() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.tags is distinct from old.tags then
    update public.syntheses set title = title where collection_id = new.id;
  end if;
  return new;
end $$;
create trigger collections_tags_reindex after update on public.collections
  for each row execute function public.collections_tags_reindex();

create table public.annotations (
  id uuid primary key default gen_random_uuid(),
  synthesis_id uuid not null references public.syntheses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('highlight', 'note')),
  anchor jsonb not null,        -- {from,to,quote,prefix,suffix}
  body text,
  audio_url text,
  color text,
  created_at timestamptz not null default now()
);

create table public.audio_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  owner_type text not null check (owner_type in ('synthesis', 'paper')),
  owner_id uuid not null,
  mode text not null check (mode in ('narrator', 'podcast')),
  voice text,
  chapters jsonb,
  script jsonb,
  storage_path text,
  size_bytes int not null default 0,
  duration_s int,
  position_s real not null default 0,
  created_at timestamptz not null default now()
);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  synthesis_id uuid not null references public.syntheses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  questions jsonb not null,
  created_at timestamptz not null default now()
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id text not null,
  answer text,
  correct boolean,
  score real,
  feedback text,
  created_at timestamptz not null default now()
);

create table public.review_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  question_id text not null,
  ease real not null default 2.5,
  interval_days int not null default 0,
  due_at timestamptz not null default now(),
  reps int not null default 0,
  primary key (user_id, quiz_id, question_id)
);

create table public.paper_links (
  source_id uuid not null references public.papers (id) on delete cascade,
  target_id uuid not null references public.papers (id) on delete cascade,
  kind text not null check (kind in ('cites', 'similar')),
  weight real not null default 1,
  primary key (source_id, target_id, kind)
);

create table public.llm_usage (
  id bigserial primary key,
  user_id uuid references auth.users (id) on delete set null,
  provider text not null,
  model text,
  task text not null,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  est_cost_usd numeric not null default 0,
  ok boolean not null,
  error text,
  created_at timestamptz not null default now()
);

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  synthesis_id uuid references public.syntheses (id) on delete set null,
  admin_id uuid references auth.users (id) on delete set null,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── indexes ─────────────────────────────
create index papers_embedding_hnsw on public.papers using hnsw (embedding vector_cosine_ops);
create index papers_doi on public.papers (doi);
create index syntheses_search_gin on public.syntheses using gin (search);
create index syntheses_user on public.syntheses (user_id);
create index collections_user_created on public.collections (user_id, created_at desc);
create index review_items_user_due on public.review_items (user_id, due_at);
create index llm_usage_provider_time on public.llm_usage (provider, created_at desc);
create index llm_usage_user_time on public.llm_usage (user_id, created_at desc);
create index annotations_synthesis on public.annotations (synthesis_id);
create index audio_assets_owner on public.audio_assets (user_id, owner_type, owner_id);
create index notifications_user on public.notifications (user_id, created_at desc);
create index email_codes_user on public.email_codes (user_id, created_at desc);
create index paper_links_target on public.paper_links (target_id);
create index quiz_attempts_quiz on public.quiz_attempts (quiz_id, created_at);
create index audit_log_time on public.audit_log (created_at desc);

-- ───────────────────────────── RLS ─────────────────────────────
alter table public.profiles enable row level security;
alter table public.plans enable row level security;
alter table public.plan_prices enable row level security;
alter table public.user_plans enable row level security;
alter table public.usage_counters enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.billing_events enable row level security;
alter table public.ai_providers enable row level security;
alter table public.app_settings enable row level security;
alter table public.invites enable row level security;
alter table public.waitlist enable row level security;
alter table public.audit_log enable row level security;
alter table public.notifications enable row level security;
alter table public.email_codes enable row level security;
alter table public.admin_step_up enable row level security;
alter table public.recovery_codes enable row level security;
alter table public.email_log enable row level security;
alter table public.collections enable row level security;
alter table public.jobs enable row level security;
alter table public.papers enable row level security;
alter table public.user_documents enable row level security;
alter table public.collection_papers enable row level security;
alter table public.paper_notes enable row level security;
alter table public.document_notes enable row level security;
alter table public.syntheses enable row level security;
alter table public.annotations enable row level security;
alter table public.audio_assets enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.review_items enable row level security;
alter table public.paper_links enable row level security;
alter table public.llm_usage enable row level security;
alter table public.moderation_actions enable row level security;

-- profiles: read/update own; role and suspended cannot be changed by users (column grants)
create policy profiles_select_own on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_update_own on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (display_name, username, bio, default_level, default_length) on public.profiles to authenticated;

-- plans & prices: anyone signed in can read active public rows
create policy plans_read on public.plans for select to authenticated, anon using (active and is_public);
create policy plan_prices_read on public.plan_prices for select to authenticated, anon using (active);

-- own read-only billing/usage rows
create policy user_plans_own on public.user_plans for select to authenticated using (user_id = auth.uid());
create policy usage_counters_own on public.usage_counters for select to authenticated using (user_id = auth.uid());
create policy subscriptions_own on public.subscriptions for select to authenticated using (user_id = auth.uid());
create policy payments_own on public.payments for select to authenticated using (user_id = auth.uid());
create policy llm_usage_own on public.llm_usage for select to authenticated using (user_id = auth.uid());

-- notifications: read own, mark read
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- research tables: owner full access
create policy collections_owner on public.collections for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy jobs_owner on public.jobs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy user_documents_owner on public.user_documents for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy document_notes_owner on public.document_notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy syntheses_owner on public.syntheses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy annotations_owner on public.annotations for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy audio_assets_owner on public.audio_assets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy quizzes_owner on public.quizzes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy quiz_attempts_owner on public.quiz_attempts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy review_items_owner on public.review_items for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy collection_papers_owner on public.collection_papers for all to authenticated
  using (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid()));

-- shared caches: readable by signed-in users, written only by the server
create policy papers_read on public.papers for select to authenticated using (true);
create policy paper_notes_read on public.paper_notes for select to authenticated using (true);
create policy paper_links_read on public.paper_links for select to authenticated using (true);

-- Admin/config tables (ai_providers, app_settings, invites, waitlist, audit_log, email_codes,
-- admin_step_up, recovery_codes, email_log, billing_events, moderation_actions) have RLS on and
-- no policies: only the service role (server code, after checks) can touch them.

-- ───────────────────────────── RPCs ─────────────────────────────

-- Atomic usage counter. Increments only if the result stays within p_limit.
-- p_limit < 0 means unlimited. Server-only (service role).
create or replace function public.consume_usage(
  p_user uuid, p_key text, p_period text, p_period_start date, p_amount int, p_limit int
) returns table (ok boolean, used int)
language plpgsql security definer set search_path = public as $$
declare v_used int;
begin
  insert into public.usage_counters as u (user_id, key, period, period_start, used)
  values (p_user, p_key, p_period, p_period_start, 0)
  on conflict (user_id, key, period, period_start) do nothing;

  update public.usage_counters as u
     set used = u.used + p_amount
   where u.user_id = p_user and u.key = p_key and u.period = p_period and u.period_start = p_period_start
     and (p_limit < 0 or u.used + p_amount <= p_limit)
  returning u.used into v_used;

  if v_used is null then
    select u.used into v_used from public.usage_counters u
     where u.user_id = p_user and u.key = p_key and u.period = p_period and u.period_start = p_period_start;
    return query select false, v_used;
  else
    return query select true, v_used;
  end if;
end $$;
revoke all on function public.consume_usage(uuid, text, text, date, int, int) from public, anon, authenticated;
grant execute on function public.consume_usage(uuid, text, text, date, int, int) to service_role;

-- Saves browser-computed embeddings (384-d) for papers that don't have one yet. Server-only.
create or replace function public.set_paper_embeddings(p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.papers pa
     set embedding = (e->>'embedding')::vector
    from jsonb_array_elements(p_rows) e
   where pa.id = (e->>'id')::uuid and pa.embedding is null;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.set_paper_embeddings(jsonb) from public, anon, authenticated;
grant execute on function public.set_paper_embeddings(jsonb) to service_role;

-- Public read of a published synthesis. Returns only public fields; uploaded
-- documents appear as metadata only (title, authors, year) — never their text.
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

-- Library search (runs as the caller, so RLS limits results to their own rows).
create or replace function public.search_library(p_query text)
returns table (synthesis_id uuid, collection_id uuid, rank real, headline text)
language sql stable security invoker set search_path = public as $$
  with q as (select websearch_to_tsquery('english', p_query) as tsq),
  direct as (
    select s.id, s.collection_id, ts_rank(s.search, q.tsq) as r,
           ts_headline('english', left(coalesce(s.plain_text, ''), 20000), q.tsq,
                       'MaxWords=24, MinWords=10, ShortWord=3') as h
    from public.syntheses s, q
    where s.search @@ q.tsq
  ),
  via_papers as (
    select s.id, s.collection_id, 0.05::real as r, pa.title as h
    from public.syntheses s
    join public.collection_papers cp on cp.collection_id = s.collection_id and cp.status = 'kept'
    join public.papers pa on pa.id = cp.paper_id, q
    where to_tsvector('english', pa.title) @@ q.tsq
  ),
  via_notes as (
    select s.id, s.collection_id, 0.08::real as r, a.body as h
    from public.syntheses s
    join public.annotations a on a.synthesis_id = s.id, q
    where a.body is not null and to_tsvector('english', a.body) @@ q.tsq
  ),
  allhits as (select * from direct union all select * from via_papers union all select * from via_notes)
  select distinct on (id) id, collection_id, r, h
  from allhits
  order by id, r desc;
$$;
grant execute on function public.search_library(text) to authenticated;

-- Pairs of papers whose embeddings are closer than the threshold (cosine similarity).
create or replace function public.similar_paper_pairs(p_ids uuid[], p_threshold real default 0.75)
returns table (source_id uuid, target_id uuid, similarity real)
language sql stable security invoker set search_path = public as $$
  select a.id, b.id, (1 - (a.embedding <=> b.embedding))::real
  from public.papers a
  join public.papers b on a.id < b.id
  where a.id = any(p_ids) and b.id = any(p_ids)
    and a.embedding is not null and b.embedding is not null
    and 1 - (a.embedding <=> b.embedding) > p_threshold;
$$;
grant execute on function public.similar_paper_pairs(uuid[], real) to authenticated;

-- Semantic search over the papers in the caller's collections.
create or replace function public.match_my_papers(p_embedding vector(384), p_limit int default 20)
returns table (paper_id uuid, collection_id uuid, similarity real)
language sql stable security invoker set search_path = public as $$
  select pa.id, cp.collection_id, (1 - (pa.embedding <=> p_embedding))::real as sim
  from public.papers pa
  join public.collection_papers cp on cp.paper_id = pa.id and cp.status = 'kept'
  join public.collections c on c.id = cp.collection_id and c.user_id = auth.uid()
  where pa.embedding is not null
  order by pa.embedding <=> p_embedding
  limit p_limit;
$$;
grant execute on function public.match_my_papers(vector, int) to authenticated;

-- ───────────────────────────── storage ─────────────────────────────
insert into storage.buckets (id, name, public)
values ('audio', 'audio', false)
on conflict (id) do nothing;

create policy "audio own read" on storage.objects for select to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "audio own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "audio own update" on storage.objects for update to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "audio own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = auth.uid()::text);

-- ───────────────────────────── seeds ─────────────────────────────
insert into public.plans (id, name, description, entitlements, is_public, sort, active) values
('free', 'Free', 'Everything you need to research on your own.', jsonb_build_object(
  'syntheses_per_day', 3,
  'syntheses_per_month', 30,
  'max_length', 'long',
  'podcast_mode', true,
  'quiz_generations_per_day', 5,
  'uploads_per_month', 10,
  'cloud_audio_mb', 200,
  'public_pages', true,
  'ai_requests_per_day', 150,
  'ai_tier', 'free_only'
), true, 0, true)
on conflict (id) do nothing;

insert into public.app_settings (key, value) values
  ('payments_enabled', 'false'),
  ('invite_only', 'true'),
  ('grace_days', '3'),
  ('passkeys_enabled', 'true'),
  ('admin_email_fallback', 'false'),
  ('active_gateways', '["paystack"]'),
  ('default_level', '"professional"'),
  ('default_length', '"long"'),
  ('flag_podcast_mode', 'true'),
  ('flag_public_pages', 'true'),
  ('flag_uploads', 'true'),
  ('flag_semantic_search', 'true')
on conflict (key) do nothing;

-- Free providers. model = null means "use the env var" (GROQ_MODEL, GEMINI_MODEL, OPENROUTER_MODELS).
insert into public.ai_providers (provider, model, tasks, priority, enabled, is_paid, rpm, rpd, tpm, tiers) values
  ('groq',       null, '{}', 10, true, false, 30, 1000, 6000,    '{free_only,paid_first}'),
  ('gemini',     null, '{}', 20, true, false, 10, 20,   250000,  '{free_only,paid_first}'),
  ('openrouter', null, '{}', 30, true, false, 20, 50,   null,    '{free_only,paid_first}');
-- Paid providers (e.g. anthropic, openai) get a row here only once their adapter exists;
-- they are added disabled from the admin panel.
