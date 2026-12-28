-- One open (unused) invite per email address, so a double click or a retried
-- request can never create two invites or send two emails.
-- Older duplicates (if any) are removed first, keeping the newest open one.
delete from public.invites a
using public.invites b
where a.email is not null
  and a.used_at is null
  and b.used_at is null
  and lower(a.email) = lower(b.email)
  and a.created_at < b.created_at;

create unique index if not exists invites_one_open_per_email
  on public.invites (lower(email))
  where email is not null and used_at is null;

-- When a plan change retires the old subscription and the gateway refuses the
-- cancel, the reason is kept here for the admin to follow up.
alter table public.subscriptions add column if not exists last_error text;
