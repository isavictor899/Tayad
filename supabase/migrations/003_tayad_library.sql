-- Tayad 2: a library that sorts the notes already on your devices.
-- Files stay on each device. Only their place on the shelves, reading progress and plans are stored here.

-- Each phone or laptop that has connected a notes folder.
create table public.tayad_devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  name       text not null,
  platform   text not null check (platform in ('android', 'web')),
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);

-- One row per distinct file, recognised by its contents (the same textbook on two devices is one row).
create table public.tayad_files (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  fingerprint text not null,
  title       text not null,
  file_name   text not null,
  ext         text not null,
  size        bigint not null,
  section     text not null check (section in ('notes', 'clinicals', 'past_papers', 'skip')),
  unit        text, -- 'surg.ortho'; null = to sort
  clinical    text,
  kind        text not null default 'lecture' check (kind in ('lecture', 'textbook', 'paper', 'guide', 'image', 'other')),
  confidence  real not null default 0,
  reason      text,
  user_filed  boolean not null default false, -- set by the person: never re-sorted automatically
  pages       int,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, fingerprint)
);
create index tayad_files_shelf_idx on public.tayad_files (user_id, section, unit);

-- Where each file lives: which device, which path inside the connected folder.
create table public.tayad_file_copies (
  user_id   uuid not null default auth.uid() references auth.users on delete cascade,
  file_id   uuid not null references public.tayad_files on delete cascade,
  device_id uuid not null references public.tayad_devices on delete cascade,
  path      text not null,
  seen_at   timestamptz not null default now(),
  primary key (file_id, device_id, path)
);
create index tayad_file_copies_device_idx on public.tayad_file_copies (device_id);

-- Where you are in each file.
create table public.tayad_progress (
  user_id        uuid not null default auth.uid() references auth.users on delete cascade,
  file_id        uuid not null references public.tayad_files on delete cascade,
  position       int not null default 1,      -- page or slide
  total          int,
  status         text not null default 'reading' check (status in ('reading', 'done')),
  seconds        int not null default 0,
  last_opened_at timestamptz not null default now(),
  primary key (user_id, file_id)
);
create index tayad_progress_recent_idx on public.tayad_progress (user_id, last_opened_at desc);

-- Minutes read per day and unit, for the balance view.
create table public.tayad_reading_log (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day     date not null,
  file_id uuid not null references public.tayad_files on delete cascade,
  unit    text,
  seconds int not null default 0,
  primary key (user_id, day, file_id)
);

-- Reading times that ring.
create table public.tayad_reminders (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  label      text not null default 'Reading time',
  days       int[] not null, -- 0 = Sunday … 6 = Saturday
  at_time    text not null check (at_time ~ '^\d{2}:\d{2}$'),
  unit       text,
  enabled    boolean not null default true,
  created_at timestamptz not null default now()
);

-- School timetable: one row per weekly class.
create table public.tayad_classes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  day        int not null check (day between 0 and 6),
  starts     text not null check (starts ~ '^\d{2}:\d{2}$'),
  ends       text check (ends ~ '^\d{2}:\d{2}$'),
  title      text not null,
  venue      text,
  lecturer   text,
  created_at timestamptz not null default now()
);

alter table public.tayad_settings
  add column if not exists class_digest_time text not null default '20:00',
  add column if not exists notify_classes boolean not null default true;

alter table public.tayad_cards
  add column if not exists unit text,
  add column if not exists file_id uuid references public.tayad_files on delete set null;

-- Add to my reading time without reading it first (two devices may add at once).
create or replace function public.tayad_log_reading(p_file uuid, p_unit text, p_seconds int, p_position int, p_total int)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.tayad_reading_log (user_id, day, file_id, unit, seconds)
  values ((select auth.uid()), (now() at time zone 'Africa/Nairobi')::date, p_file, p_unit, greatest(p_seconds, 0))
  on conflict (user_id, day, file_id) do update set seconds = public.tayad_reading_log.seconds + excluded.seconds, unit = excluded.unit;
  insert into public.tayad_progress (user_id, file_id, position, total, seconds, last_opened_at)
  values ((select auth.uid()), p_file, greatest(p_position, 1), p_total, greatest(p_seconds, 0), now())
  on conflict (user_id, file_id) do update set
    position = excluded.position,
    total = coalesce(excluded.total, public.tayad_progress.total),
    seconds = public.tayad_progress.seconds + excluded.seconds,
    last_opened_at = now();
$$;

do $$
declare t text;
begin
  foreach t in array array['tayad_devices','tayad_files','tayad_file_copies','tayad_progress','tayad_reading_log','tayad_reminders','tayad_classes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;
