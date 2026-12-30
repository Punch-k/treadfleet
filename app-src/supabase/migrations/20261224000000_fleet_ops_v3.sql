-- TreadFleet v3: fleet maintenance modules move from the demo store into the database.
-- Bays, preventive maintenance, driver inspections (DVIR), drivers and incidents, fuel, vendors and purchase orders,
-- geofences and technician time. Security rules:
--   * cost prices, vendors and POs: owner/office only (technicians and fleets never see costs)
--   * driver, incident and fuel records belong to the fleet: fleet users manage their own; technicians see none of it
--   * every row that points at a unit must point at a unit of the SAME company and fleet (no cross-tenant links)
--   * card numbers are never stored, only the last 4 digits
--   * money and stock changes go through functions that check the role, run in one transaction and are audited

-- ---------- tables ----------
create table public.bays (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  unique (company_id, name)
);

create table public.pm_schedules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  task text not null check (length(task) between 1 and 200),
  every_km integer check (every_km > 0), every_hours integer check (every_hours > 0), every_days integer check (every_days > 0),
  last_km integer check (last_km >= 0), last_hours integer check (last_hours >= 0), last_at timestamptz,
  created_at timestamptz not null default now(),
  check (every_km is not null or every_hours is not null or every_days is not null)
);
create index on public.pm_schedules(company_id, unit_id);

create table public.dvirs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  driver_name text not null check (length(driver_name) between 1 and 120),
  at timestamptz not null default now(),
  odometer_km integer check (odometer_km >= 0),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  status text not null default 'open' check (status in ('open','converted','no_defects')),
  request_id uuid references public.service_requests(id) on delete set null,
  created_by uuid default auth.uid()
);
create index on public.dvirs(company_id, fleet_id, status);

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  phone text, licence_class text, licence_expires date,
  score smallint not null default 100 check (score between 0 and 100),
  active boolean not null default true
);

create table public.driver_events (
  id bigserial primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  unit_id uuid references public.units(id) on delete set null,
  kind text not null check (kind in ('hard_brake','speeding','idling','harsh_corner')),
  at timestamptz not null default now()
);

create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  driver_id uuid references public.drivers(id) on delete set null,
  unit_id uuid references public.units(id) on delete set null,
  at timestamptz not null default now(),
  summary text not null check (length(summary) between 1 and 2000),
  claim_status text not null default 'open' check (claim_status in ('open','filed','closed')),
  cost_cents integer check (cost_cents >= 0)
);

create table public.fuel_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  at timestamptz not null default now(),
  litres numeric(8,2) not null check (litres > 0 and litres < 2000),
  cents integer not null check (cents >= 0),
  odometer_km integer not null check (odometer_km >= 0),
  vendor text,
  card_last4 text check (card_last4 ~ '^[0-9]{4}$'),   -- never the full card number
  flag text
);
create index on public.fuel_entries(company_id, fleet_id, at desc);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  email text, phone text,
  lead_days integer not null default 3 check (lead_days between 0 and 120)
);

create table public.vendor_prices (
  company_id uuid not null references public.companies(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  price_item_id uuid not null references public.price_items(id) on delete cascade,
  cost_cents integer not null check (cost_cents >= 0),
  primary key (vendor_id, price_item_id)
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  number integer not null,
  vendor_id uuid not null references public.vendors(id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','sent','received','cancelled')),
  auto boolean not null default false,
  created_at timestamptz not null default now(), sent_at timestamptz, received_at timestamptz, received_by uuid,
  unique (company_id, number)
);

create table public.po_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  price_item_id uuid not null references public.price_items(id) on delete restrict,
  qty integer not null check (qty > 0 and qty <= 10000),
  cost_cents integer not null check (cost_cents >= 0),
  location text not null check (length(location) between 1 and 60)
);

create table public.geofences (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid references public.fleets(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_km numeric(7,3) not null check (radius_km > 0 and radius_km <= 200),
  kind text not null check (kind in ('yard','customer','restricted'))
);

create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  task text not null default 'labour' check (length(task) between 1 and 100),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  check (ended_at is null or ended_at > started_at)
);
create index on public.time_entries(job_id);

-- ---------- integrity: no cross-tenant or cross-fleet references ----------
-- Foreign keys only prove a row exists; these triggers prove it belongs to the same company (and fleet).
create or replace function public.check_same_tenant() returns trigger language plpgsql security definer set search_path = public as $$
declare ok boolean; r jsonb := to_jsonb(new); c uuid := (to_jsonb(new)->>'company_id')::uuid;
  fl uuid := (r->>'fleet_id')::uuid; un uuid := (r->>'unit_id')::uuid; dr uuid := (r->>'driver_id')::uuid;
begin
  -- fields are read from a JSON copy because not every table has every column
  if un is not null and r ? 'fleet_id' then
    select exists(select 1 from public.units u where u.id = un and u.company_id = c and u.fleet_id = fl) into ok;
    if not ok then raise exception 'unit does not belong to this fleet'; end if;
  end if;
  if dr is not null then
    select exists(select 1 from public.drivers d where d.id = dr and d.company_id = c and d.fleet_id = fl) into ok;
    if not ok then raise exception 'driver does not belong to this fleet'; end if;
  end if;
  if fl is not null then
    select exists(select 1 from public.fleets f where f.id = fl and f.company_id = c) into ok;
    if not ok then raise exception 'fleet does not belong to this company'; end if;
  end if;
  if TG_TABLE_NAME = 'vendor_prices' then
    select exists(select 1 from public.vendors v where v.id = (r->>'vendor_id')::uuid and v.company_id = c)
       and exists(select 1 from public.price_items p where p.id = (r->>'price_item_id')::uuid and p.company_id = c) into ok;
    if not ok then raise exception 'vendor or item belongs to another company'; end if;
  elsif TG_TABLE_NAME = 'purchase_orders' then
    select exists(select 1 from public.vendors v where v.id = (r->>'vendor_id')::uuid and v.company_id = c) into ok;
    if not ok then raise exception 'vendor belongs to another company'; end if;
  elsif TG_TABLE_NAME = 'po_lines' then
    select exists(select 1 from public.purchase_orders o where o.id = (r->>'po_id')::uuid and o.company_id = c and o.status = 'draft')
       and exists(select 1 from public.price_items p where p.id = (r->>'price_item_id')::uuid and p.company_id = c) into ok;
    if not ok then raise exception 'PO lines can only be added to a draft PO of the same company'; end if;
  elsif TG_TABLE_NAME = 'time_entries' then
    select exists(select 1 from public.jobs j where j.id = (r->>'job_id')::uuid and j.company_id = c and j.status not in ('approved','sent','closed')) into ok;
    if not ok then raise exception 'time can only be logged on an open job of the same company'; end if;
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['pm_schedules','dvirs','drivers','driver_events','incidents','fuel_entries','vendor_prices','purchase_orders','po_lines','geofences','time_entries'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.check_same_tenant()', t || '_tenant', t);
  end loop;
end $$;

-- Time entries freeze once the job is invoiced; technicians can only touch their own.
create or replace function public.time_entries_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare st text;
begin
  select status into st from public.jobs where id = coalesce(old.job_id, new.job_id);
  if st in ('approved','sent','closed') then raise exception 'this job is invoiced; its time can no longer change'; end if;
  if TG_OP <> 'INSERT' and not public.has_role(old.company_id, array['owner','office']) and old.user_id is distinct from auth.uid() then
    raise exception 'technicians can only change their own time';
  end if;
  return coalesce(new, old);
end $$;
create trigger time_entries_guard before update or delete on public.time_entries for each row execute function public.time_entries_guard();

-- Audit money and stock-relevant changes.
create or replace function public.audit_row() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log(company_id, action, detail)
  values (coalesce(new.company_id, old.company_id), TG_TABLE_NAME || '_' || lower(TG_OP),
          jsonb_build_object('old', case when TG_OP <> 'INSERT' then to_jsonb(old) end, 'new', case when TG_OP <> 'DELETE' then to_jsonb(new) end));
  return coalesce(new, old);
end $$;
create trigger vendor_prices_audit after insert or update or delete on public.vendor_prices for each row execute function public.audit_row();
create trigger purchase_orders_audit after update or delete on public.purchase_orders for each row execute function public.audit_row();
create trigger incidents_audit after update of cost_cents, claim_status or delete on public.incidents for each row execute function public.audit_row();

-- ---------- row-level security ----------
do $$ declare t text; begin
  foreach t in array array['bays','pm_schedules','dvirs','drivers','driver_events','incidents','fuel_entries','vendors','vendor_prices','purchase_orders','po_lines','geofences','time_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- bays: whole staff reads; owner/office manage
create policy bays_read on public.bays for select to authenticated using (public.is_member(company_id));
create policy bays_write on public.bays for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));

-- preventive maintenance: staff read, owner/office manage, fleet reads its own
create policy pm_staff_read on public.pm_schedules for select to authenticated using (public.is_member(company_id));
create policy pm_write on public.pm_schedules for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy pm_fleet_read on public.pm_schedules for select to authenticated using (public.is_fleet_user(company_id, fleet_id));

-- DVIR: staff read; owner/office manage; fleet reads its own and files new open ones
create policy dvir_staff_read on public.dvirs for select to authenticated using (public.is_member(company_id));
create policy dvir_write on public.dvirs for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy dvir_fleet_read on public.dvirs for select to authenticated using (public.is_fleet_user(company_id, fleet_id));
create policy dvir_fleet_insert on public.dvirs for insert to authenticated
  with check (public.is_fleet_user(company_id, fleet_id) and status = 'open' and request_id is null and created_by = auth.uid());

-- drivers, driver events, incidents, fuel: owner/office and the fleet itself; technicians see none of it
create policy drivers_office on public.drivers for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy drivers_fleet on public.drivers for all to authenticated using (public.is_fleet_user(company_id, fleet_id)) with check (public.is_fleet_user(company_id, fleet_id));
create policy devents_office on public.driver_events for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy devents_fleet_read on public.driver_events for select to authenticated using (public.is_fleet_user(company_id, fleet_id));
create policy incidents_office on public.incidents for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy incidents_fleet on public.incidents for all to authenticated using (public.is_fleet_user(company_id, fleet_id)) with check (public.is_fleet_user(company_id, fleet_id));
create policy fuel_office on public.fuel_entries for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy fuel_fleet on public.fuel_entries for all to authenticated using (public.is_fleet_user(company_id, fleet_id)) with check (public.is_fleet_user(company_id, fleet_id));

-- vendors, cost prices and purchase orders: owner/office only
create policy vendors_office on public.vendors for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy vprices_office on public.vendor_prices for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy po_office_read on public.purchase_orders for select to authenticated using (public.has_role(company_id, array['owner','office']));
create policy po_office_insert on public.purchase_orders for insert to authenticated with check (public.has_role(company_id, array['owner','office']) and status = 'draft');
create policy po_office_update on public.purchase_orders for update to authenticated
  using (public.has_role(company_id, array['owner','office']) and status in ('draft','sent'))
  with check (public.has_role(company_id, array['owner','office']) and status in ('draft','sent','cancelled'));   -- 'received' only via receive_po()
create policy pol_office on public.po_lines for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));

-- geofences: staff read; owner/office manage; fleet manages its own
create policy geo_staff_read on public.geofences for select to authenticated using (public.is_member(company_id));
create policy geo_office on public.geofences for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy geo_fleet on public.geofences for all to authenticated using (public.is_fleet_user(company_id, fleet_id)) with check (public.is_fleet_user(company_id, fleet_id));

-- time: technicians log their own on jobs they can see; owner/office see and correct all
create policy time_office on public.time_entries for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy time_tech_read on public.time_entries for select to authenticated using (public.is_member(company_id) and user_id = auth.uid());
create policy time_tech_insert on public.time_entries for insert to authenticated with check (public.is_member(company_id) and user_id = auth.uid() and public.can_see_job_id(job_id));
create policy time_tech_update on public.time_entries for update to authenticated using (public.is_member(company_id) and user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- functions the app calls ----------
-- Receive a purchase order: stock goes up at each line's location, moves are recorded, all in one transaction, once.
create or replace function public.receive_po(p_po uuid) returns integer language plpgsql security definer set search_path = public as $$
declare o public.purchase_orders; l record; n integer := 0;
begin
  select * into o from public.purchase_orders where id = p_po for update;
  if not found then raise exception 'purchase order not found'; end if;
  if not public.has_role(o.company_id, array['owner','office']) then raise exception 'only the owner or office can receive stock'; end if;
  if o.status = 'received' then raise exception 'this purchase order was already received'; end if;
  if o.status = 'cancelled' then raise exception 'this purchase order is cancelled'; end if;
  for l in select * from public.po_lines where po_id = o.id loop
    insert into public.stock_levels(company_id, price_item_id, location, qty) values (o.company_id, l.price_item_id, l.location, l.qty)
      on conflict (company_id, price_item_id, location) do update set qty = public.stock_levels.qty + excluded.qty;
    insert into public.stock_moves(company_id, price_item_id, to_location, qty, reason) values (o.company_id, l.price_item_id, l.location, l.qty, 'received');
    n := n + l.qty;
  end loop;
  if n = 0 then raise exception 'this purchase order has no lines'; end if;
  update public.purchase_orders set status = 'received', received_at = now(), received_by = auth.uid() where id = o.id;
  insert into public.audit_log(company_id, action, detail) values (o.company_id, 'po_received', jsonb_build_object('po', o.number, 'units', n));
  return n;
end $$;

-- Turn a driver inspection with failed items into a service request for the shop.
create or replace function public.convert_dvir(p_dvir uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare d public.dvirs; failed text; rid uuid;
begin
  select * into d from public.dvirs where id = p_dvir for update;
  if not found then raise exception 'inspection not found'; end if;
  if not public.has_role(d.company_id, array['owner','office']) then raise exception 'only the owner or office can convert inspections'; end if;
  if d.status <> 'open' then raise exception 'this inspection is already handled'; end if;
  select string_agg((i->>'item') || coalesce(': ' || (i->>'note'), ''), '; ') into failed
    from jsonb_array_elements(d.items) i where coalesce((i->>'ok')::boolean, true) = false;
  if failed is null then
    update public.dvirs set status = 'no_defects' where id = d.id;
    return null;
  end if;
  insert into public.service_requests(company_id, fleet_id, channel, sender, body)
    values (d.company_id, d.fleet_id, 'portal', d.driver_name, 'Inspection defects on unit: ' || failed) returning id into rid;
  update public.dvirs set status = 'converted', request_id = rid where id = d.id;
  insert into public.audit_log(company_id, action, detail) values (d.company_id, 'dvir_converted', jsonb_build_object('dvir', d.id, 'request', rid));
  return rid;
end $$;

revoke all on function public.receive_po(uuid) from public, anon;
revoke all on function public.convert_dvir(uuid) from public, anon;
grant execute on function public.receive_po(uuid) to authenticated;
grant execute on function public.convert_dvir(uuid) to authenticated;
