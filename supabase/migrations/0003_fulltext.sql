-- Open-access full text is read from the paper's PDF once and cached in papers.
-- A PDF that couldn't be read is not tried again for a week.
alter table public.papers add column if not exists fulltext_tried_at timestamptz;
