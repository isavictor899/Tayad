-- Lecture schedules list a topic for each date. Those rows carry the date and the course they belong to;
-- weekly classes leave both empty.
alter table public.tayad_classes
  add column if not exists on_date date,
  add column if not exists course text;
