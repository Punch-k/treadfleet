-- TreadFleet v4: columns the app already uses, so the hosted app keeps everything the demo shows.
alter table public.jobs
  add column if not exists history jsonb not null default '[]' check (jsonb_typeof(history) = 'array');
alter table public.units
  add column if not exists pos jsonb,
  add column if not exists readings jsonb not null default '[]' check (jsonb_typeof(readings) = 'array'),
  add column if not exists vin text check (vin is null or vin ~ '^[A-HJ-NPR-Z0-9]{11,17}$'),
  add column if not exists reg_expires date, add column if not exists acquired_at date,
  add column if not exists purchase_cents integer check (purchase_cents >= 0),
  add column if not exists warranty_until date, add column if not exists dispose_at date,
  add column if not exists engine_hours integer check (engine_hours >= 0),
  add column if not exists driver_id uuid references public.drivers(id) on delete set null,
  add column if not exists docs jsonb not null default '[]' check (jsonb_typeof(docs) = 'array');
alter table public.technicians
  add column if not exists status text not null default 'available' check (status in ('available','on_job','driving','off')),
  add column if not exists lat double precision check (lat between -90 and 90),
  add column if not exists lng double precision check (lng between -180 and 180);
alter table public.time_entries add column if not exists tech_name text;
alter table public.dvirs add column if not exists job_id uuid references public.jobs(id) on delete set null;
