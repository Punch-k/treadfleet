-- TreadFleet v7: tire-level tracking (DOT code, position, life history, cost).
create table public.tires (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  dot text not null check (dot ~ '^DOT [A-Z0-9]{7,13}$' and substring(dot from '(\d{2})\d{2}$')::int between 1 and 53),
  brand text not null check (length(brand) between 1 and 60), model text, size text not null check (length(size) between 3 and 30), load_range text,
  kind text not null default 'new' check (kind in ('new','retread')), retreads smallint not null default 0 check (retreads between 0 and 5),
  cost_cents integer not null check (cost_cents >= 0),
  status text not null default 'in_stock' check (status in ('in_stock','mounted','removed','at_retreader','scrapped')),
  fleet_id uuid references public.fleets(id) on delete set null,
  unit_id uuid references public.units(id) on delete set null,
  pos_key text check (pos_key ~ '^(steer|drive|trailer|tag|lift)\d+-[LR](-(in|out))?$'),
  mounted_km integer check (mounted_km >= 0), km_run integer not null default 0 check (km_run >= 0),
  tread32 smallint check (tread32 between 0 and 40),
  events jsonb not null default '[]' check (jsonb_typeof(events) = 'array'),
  -- a mounted tire must be on a unit position; anything else must not be
  check ((status = 'mounted') = (unit_id is not null and pos_key is not null))
);
-- one live tire per DOT per company, and one mounted tire per wheel position
create unique index tires_dot_live on public.tires(company_id, dot) where status <> 'scrapped';
create unique index tires_one_per_position on public.tires(unit_id, pos_key) where status = 'mounted';
create index on public.tires(company_id, status);

create trigger tires_tenant before insert or update on public.tires for each row execute function public.check_same_tenant();
create trigger tires_audit after update of cost_cents, status or delete on public.tires for each row execute function public.audit_row();

alter table public.tires enable row level security;
revoke all on public.tires from anon;
-- staff (incl. technicians, who change tires) read all; owner/office and technicians write; fleets read their own tires
create policy tires_staff_read on public.tires for select to authenticated using (public.is_member(company_id));
create policy tires_staff_write on public.tires for all to authenticated using (public.is_member(company_id)) with check (public.is_member(company_id));
create policy tires_fleet_read on public.tires for select to authenticated using (public.is_fleet_user(company_id, fleet_id));
-- technicians cannot change what a tire cost
create or replace function public.tires_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(coalesce(new.company_id, old.company_id), array['owner','office']) then
    if TG_OP = 'UPDATE' and (new.cost_cents is distinct from old.cost_cents or new.dot is distinct from old.dot) then raise exception 'only the office can change a tire''s cost or DOT'; end if;
    if TG_OP = 'DELETE' then raise exception 'only the office can delete a tire'; end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger tires_guard before update or delete on public.tires for each row execute function public.tires_guard();

-- what came off / went on during a job, shown on the invoice and in the fleet portal
alter table public.jobs add column tire_changes jsonb not null default '[]' check (jsonb_typeof(tire_changes) = 'array');
