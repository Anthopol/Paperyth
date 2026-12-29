-- Invite codes expire (default 14 days; admin setting invite_expiry_days).
-- Open invites that existed before this get 14 days from now, so none expire by surprise.
alter table public.invites add column if not exists expires_at timestamptz;

update public.invites
set expires_at = now() + interval '14 days'
where expires_at is null and used_at is null;
