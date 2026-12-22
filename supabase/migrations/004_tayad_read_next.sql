-- The "Read next" list, shared between phone and laptop.
alter table public.tayad_settings add column if not exists read_next jsonb not null default '[]'::jsonb;
