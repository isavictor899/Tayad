-- Tayad lives in the shared "kanyagia" Supabase project, kept apart by the tayad_ prefix.
-- Every user table is private to its owner via row-level security.

create table public.tayad_topics (
  id        text primary key,
  rotation  text not null check (rotation in ('imed', 'paeds', 'rh', 'surg')),
  area      text not null,
  name      text not null,
  kind      text not null default 'topic' check (kind in ('topic', 'clerkship', 'osce')),
  position  int  not null default 0
);

create table public.tayad_settings (
  user_id         uuid primary key default auth.uid() references auth.users on delete cascade,
  exam_date       date,
  daily_new_cards int  not null default 20,
  rotation_order  text[] not null default '{imed,paeds,rh,surg}',
  updated_at      timestamptz not null default now()
);

create table public.tayad_documents (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  title      text not null,
  file_name  text,
  file_type  text not null check (file_type in ('pdf', 'docx', 'pptx', 'image', 'text', 'note')),
  kind       text not null default 'notes' check (kind in ('notes', 'book', 'clerkship', 'past_paper', 'own_note')),
  rotation   text check (rotation in ('imed', 'paeds', 'rh', 'surg')),
  topic_id   text references public.tayad_topics on delete set null,
  folder     text,
  hash       text,
  pages      int,
  size_bytes bigint,
  status     text not null default 'ready' check (status in ('ready', 'needs_ocr', 'processing', 'error')),
  error      text,
  created_at timestamptz not null default now(),
  unique (user_id, hash)
);

create table public.tayad_sections (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users on delete cascade,
  document_id  uuid not null references public.tayad_documents on delete cascade,
  topic_id     text references public.tayad_topics on delete set null,
  position     int  not null,
  heading      text,
  page_from    int,
  page_to      int,
  content_html text not null default '',
  content_text text not null default '',
  ai_draft     boolean not null default false,
  verified     boolean not null default true,
  starred      boolean not null default false,
  tsv tsvector generated always as (
    setweight(to_tsvector('english', coalesce(heading, '')), 'A') ||
    setweight(to_tsvector('english', content_text), 'B')
  ) stored,
  updated_at   timestamptz not null default now()
);
create index tayad_sections_tsv_idx on public.tayad_sections using gin (tsv);
create index tayad_sections_doc_idx on public.tayad_sections (document_id, position);
create index tayad_sections_topic_idx on public.tayad_sections (user_id, topic_id);

create table public.tayad_cards (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  topic_id      text references public.tayad_topics on delete set null,
  section_id    uuid references public.tayad_sections on delete set null,
  kind          text not null check (kind in ('flash', 'mcq', 'saq')),
  prompt        text not null,
  options       jsonb,
  answer        text not null,
  explanation   text,
  source        text,
  ai_draft      boolean not null default false,
  due_at        timestamptz not null default now(),
  interval_days real not null default 0,
  ease          real not null default 2.5,
  reps          int  not null default 0,
  lapses        int  not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index tayad_cards_due_idx on public.tayad_cards (user_id, due_at);
create index tayad_cards_topic_idx on public.tayad_cards (user_id, topic_id);

create table public.tayad_reviews (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  card_id     uuid not null references public.tayad_cards on delete cascade,
  grade       smallint not null check (grade between 0 and 3),
  reviewed_at timestamptz not null default now()
);
create index tayad_reviews_user_idx on public.tayad_reviews (user_id, reviewed_at desc);
create index tayad_reviews_card_idx on public.tayad_reviews (card_id);

create table public.tayad_topic_progress (
  user_id         uuid not null default auth.uid() references auth.users on delete cascade,
  topic_id        text not null references public.tayad_topics on delete cascade,
  status          text not null default 'not_started' check (status in ('not_started', 'reading', 'revised')),
  revised_count   int  not null default 0,
  last_revised_at timestamptz,
  primary key (user_id, topic_id)
);

-- Row-level security
alter table public.tayad_topics enable row level security;
create policy "topics readable by signed-in users" on public.tayad_topics
  for select to authenticated using (true);

do $$
declare t text;
begin
  foreach t in array array['tayad_settings','tayad_documents','tayad_sections','tayad_cards','tayad_reviews','tayad_topic_progress']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t);
  end loop;
end $$;

-- Full-text search over your notes (RLS applies: security invoker).
create or replace function public.tayad_search(q text)
returns table (id uuid, document_id uuid, topic_id text, heading text, page_from int, snippet text, rank real)
language sql stable security invoker set search_path = public as $$
  select s.id, s.document_id, s.topic_id, s.heading, s.page_from,
         ts_headline('english', s.content_text, websearch_to_tsquery('english', q),
                     'MaxFragments=2, MaxWords=28, MinWords=10, StartSel=<mark>, StopSel=</mark>'),
         ts_rank(s.tsv, websearch_to_tsquery('english', q))
  from public.tayad_sections s
  where s.tsv @@ websearch_to_tsquery('english', q)
  order by 7 desc
  limit 40
$$;
