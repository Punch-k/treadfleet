-- TreadFleet v2: units and tires, technicians, stock, casings, service requests, payments, quotes, alert rules,
-- the fleet portal (fleet customers log in and see only their own records), and invoices sent from the truck.

-- ---------- roles: staff vs fleet portal users ----------
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('owner','office','tech','fleet'));
alter table public.members add column if not exists fleet_id uuid references public.fleets(id) on delete cascade;
alter table public.members add constraint members_fleet_role check ((role = 'fleet') = (fleet_id is not null));

-- is_member now means "staff of this company". Fleet portal users are not staff and see nothing through it.
create or replace function public.is_member(c uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.members m where m.company_id = c and m.user_id = auth.uid() and m.role in ('owner','office','tech')) $$;
create or replace function public.is_fleet_user(c uuid, f uuid) returns boolean language sql stable security definer set search_path = public as
$$ select f is not null and exists(select 1 from public.members m where m.company_id = c and m.user_id = auth.uid() and m.role = 'fleet' and m.fleet_id = f) $$;

-- ---------- new columns ----------
alter table public.companies add column if not exists tech_sends_invoice boolean not null default true;
alter table public.fleets add column if not exists phone text, add column if not exists contact text, add column if not exists terms_days integer not null default 30 check (terms_days between 0 and 180);
alter table public.jobs
  add column if not exists unit_id uuid,
  add column if not exists priority text not null default 'normal' check (priority in ('urgent','high','normal')),
  add column if not exists scheduled_at timestamptz, add column if not exists duration_min integer,
  add column if not exists started_at timestamptz, add column if not exists completed_at timestamptz,
  add column if not exists lat double precision, add column if not exists lng double precision,
  add column if not exists due_at timestamptz, add column if not exists paid_at timestamptz,
  add column if not exists signature jsonb, add column if not exists checklist jsonb, add column if not exists readings jsonb,
  add column if not exists request_id uuid;
alter table public.torque_records add column if not exists confirmed_by_tech timestamptz;

-- ---------- new tables ----------
create table public.units (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid not null references public.fleets(id) on delete cascade,
  number text not null, kind text not null check (kind in ('tractor','trailer','straight')),
  config text not null, make text, year smallint, plate text, odometer_km integer,
  mount text check (mount in ('hub-piloted-m22','stud-piloted-3/4','stud-piloted-1-1/8')),
  tires jsonb not null default '{}',              -- position key -> {size, brand, tread32, psi, installedAt}
  unique (company_id, fleet_id, number)
);
create table public.tread_readings (
  id bigserial primary key,
  company_id uuid not null references public.companies(id) on delete cascade,
  unit_id uuid not null references public.units(id) on delete cascade,
  pos_key text not null, tread32 smallint not null check (tread32 between 0 and 40), psi smallint,
  job_id uuid references public.jobs(id) on delete set null, at timestamptz not null default now()
);
create index on public.tread_readings(unit_id, pos_key, at);
create table public.technicians (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid, name text not null, phone text, truck text, color text,
  skills text[] not null default '{}', shift_start time, shift_end time, active boolean not null default true
);
create table public.stock_levels (
  company_id uuid not null references public.companies(id) on delete cascade,
  price_item_id uuid not null references public.price_items(id) on delete cascade,
  location text not null, qty integer not null default 0 check (qty >= 0), min integer not null default 0,
  primary key (company_id, price_item_id, location)
);
create table public.stock_moves (
  id bigserial primary key, company_id uuid not null references public.companies(id) on delete cascade,
  price_item_id uuid not null references public.price_items(id) on delete cascade,
  from_location text, to_location text, qty integer not null, reason text not null check (reason in ('job','transfer','received','count')),
  job_id uuid references public.jobs(id) on delete set null, at timestamptz not null default now(), user_id uuid default auth.uid()
);
create table public.casings (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid references public.fleets(id) on delete set null, from_job_id uuid references public.jobs(id) on delete set null,
  size text not null, from_unit text, status text not null default 'removed' check (status in ('removed','at_retreader','credited','scrapped')),
  retreader text, removed_at timestamptz not null default now(), sent_at timestamptz, credited_at timestamptz, credit_cents integer
);
create table public.service_requests (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
  fleet_id uuid references public.fleets(id) on delete set null,
  channel text not null check (channel in ('sms','email','whatsapp','voicemail','phone','portal')),
  sender text, body text not null, guess jsonb, status text not null default 'new' check (status in ('new','converted','dismissed')),
  job_id uuid references public.jobs(id) on delete set null, received_at timestamptz not null default now(), created_by uuid default auth.uid()
);
create table public.payments (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade, at timestamptz not null default now(),
  amount_cents integer not null check (amount_cents > 0), method text not null check (method in ('eft','cheque','card','other')), ref text
);
create table public.quotes (
  id uuid primary key default gen_random_uuid(), company_id uuid not null references public.companies(id) on delete cascade,
  number integer not null, fleet_id uuid references public.fleets(id) on delete set null, unit_id uuid references public.units(id) on delete set null,
  unit text, po text, title text not null default '', type text check (type in ('road_call','yard_check','shop')), province text not null,
  status text not null default 'draft' check (status in ('draft','sent','approved','declined')),
  valid_days integer not null default 30, created_at timestamptz not null default now(), sent_at timestamptz,
  decided_at timestamptz, decided_by uuid, decision_note text, job_id uuid references public.jobs(id) on delete set null, from_job_id uuid references public.jobs(id) on delete set null,
  unique (company_id, number)
);
create table public.quote_lines (
  id uuid primary key default gen_random_uuid(), quote_id uuid not null references public.quotes(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade, price_item_id uuid references public.price_items(id) on delete set null,
  description text not null, qty numeric(10,2) not null default 1, unit_price_cents integer not null, taxable boolean not null default true, sort integer not null default 0
);
create table public.alert_rules (
  company_id uuid not null references public.companies(id) on delete cascade,
  id text not null check (id in ('low_tread','torque_range','po_missing','retorque_overdue','invoice_overdue','low_stock')),
  enabled boolean not null default true, threshold numeric, primary key (company_id, id)
);

-- ---------- row-level security ----------
do $$ declare t text; begin
  foreach t in array array['units','tread_readings','technicians','stock_levels','stock_moves','casings','service_requests','payments','quotes','quote_lines','alert_rules'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- staff: everyone in the company reads; owner/office write. Techs also write tread readings and requests.
create policy units_staff on public.units for select to authenticated using (public.is_member(company_id));
create policy units_fleet on public.units for select to authenticated using (public.is_fleet_user(company_id, fleet_id));
create policy units_write on public.units for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy units_tech_update on public.units for update to authenticated using (public.has_role(company_id, array['tech'])) with check (public.has_role(company_id, array['tech']));

create policy readings_staff on public.tread_readings for all to authenticated using (public.is_member(company_id)) with check (public.is_member(company_id));
create policy readings_fleet on public.tread_readings for select to authenticated using (exists(select 1 from public.units u where u.id = unit_id and public.is_fleet_user(u.company_id, u.fleet_id)));

create policy techs_read on public.technicians for select to authenticated using (public.is_member(company_id));
create policy techs_write on public.technicians for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy stock_read on public.stock_levels for select to authenticated using (public.is_member(company_id));
create policy stock_write on public.stock_levels for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy moves_read on public.stock_moves for select to authenticated using (public.is_member(company_id));
create policy moves_insert on public.stock_moves for insert to authenticated with check (public.is_member(company_id));
create policy casings_staff on public.casings for all to authenticated using (public.is_member(company_id)) with check (public.has_role(company_id, array['owner','office']));
create policy payments_staff on public.payments for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy rules_read on public.alert_rules for select to authenticated using (public.is_member(company_id));
create policy rules_write on public.alert_rules for all to authenticated using (public.has_role(company_id, array['owner'])) with check (public.has_role(company_id, array['owner']));

create policy requests_staff on public.service_requests for all to authenticated using (public.is_member(company_id)) with check (public.is_member(company_id));
create policy requests_fleet_read on public.service_requests for select to authenticated using (public.is_fleet_user(company_id, fleet_id));
create policy requests_fleet_insert on public.service_requests for insert to authenticated with check (public.is_fleet_user(company_id, fleet_id) and channel = 'portal' and status = 'new');

create policy quotes_staff on public.quotes for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy quotes_fleet_read on public.quotes for select to authenticated using (status <> 'draft' and public.is_fleet_user(company_id, fleet_id));
create policy qlines_staff on public.quote_lines for all to authenticated using (public.has_role(company_id, array['owner','office'])) with check (public.has_role(company_id, array['owner','office']));
create policy qlines_fleet_read on public.quote_lines for select to authenticated using (exists(select 1 from public.quotes q where q.id = quote_id and q.status <> 'draft' and public.is_fleet_user(q.company_id, q.fleet_id)));

-- fleet users see their own jobs (status, history) and invoices, never other fleets'
create policy jobs_fleet_read on public.jobs for select to authenticated using (public.is_fleet_user(company_id, fleet_id));
create policy lines_fleet_read on public.job_lines for select to authenticated using (exists(select 1 from public.jobs j where j.id = job_id and j.status in ('sent','closed') and public.is_fleet_user(j.company_id, j.fleet_id)));
create policy torque_fleet_read on public.torque_records for select to authenticated using (exists(select 1 from public.jobs j where j.id = job_id and public.is_fleet_user(j.company_id, j.fleet_id)));
create policy fleets_own_read on public.fleets for select to authenticated using (public.is_fleet_user(company_id, id));
create policy companies_fleet_read on public.companies for select to authenticated using (exists(select 1 from public.members m where m.company_id = id and m.user_id = auth.uid() and m.role = 'fleet'));

-- ---------- functions ----------
-- Fleet approves or declines a quote. The only change a fleet user can make to a quote.
create or replace function public.decide_quote(p_quote uuid, p_ok boolean, p_note text default null) returns text language plpgsql security definer set search_path = public as $$
declare q public.quotes;
begin
  select * into q from public.quotes where id = p_quote for update;
  if not found then raise exception 'quote not found'; end if;
  if not (public.is_fleet_user(q.company_id, q.fleet_id) or public.has_role(q.company_id, array['owner','office'])) then raise exception 'not allowed'; end if;
  if q.status <> 'sent' then raise exception 'quote is not waiting for a decision'; end if;
  update public.quotes set status = case when p_ok then 'approved' else 'declined' end, decided_at = now(), decided_by = auth.uid(), decision_note = p_note where id = q.id;
  insert into public.audit_log(company_id, action, detail) values (q.company_id, case when p_ok then 'quote_approved' else 'quote_declined' end, jsonb_build_object('quote', q.number, 'note', p_note));
  return case when p_ok then 'approved' else 'declined' end;
end $$;

-- A technician (or the office) sends the invoice from the truck: numbers it, marks it sent with a due date,
-- logs it. The send-invoice edge function then emails the fleet and the office copy.
create or replace function public.send_invoice(p_job uuid) returns text language plpgsql security definer set search_path = public as $$
declare j public.jobs; c public.companies; f public.fleets; inv text; staff boolean; assigned boolean;
begin
  select * into j from public.jobs where id = p_job for update;
  if not found then raise exception 'job not found'; end if;
  select * into c from public.companies where id = j.company_id;
  staff := public.has_role(j.company_id, array['owner','office']);
  assigned := j.tech_user_id = auth.uid() and public.has_role(j.company_id, array['tech']);
  if not (staff or (assigned and c.tech_sends_invoice)) then raise exception 'not allowed to send this invoice'; end if;
  if j.status in ('sent','closed') then return j.invoice_no; end if;
  if not exists(select 1 from public.job_lines where job_id = j.id) then raise exception 'no lines to invoice'; end if;
  select * into f from public.fleets where id = j.fleet_id;
  if f.id is null then raise exception 'job has no fleet'; end if;
  if coalesce(trim(j.unit), '') = '' then raise exception 'unit number missing'; end if;
  if f.po_required and coalesce(trim(j.po), '') = '' then raise exception 'PO missing'; end if;
  if exists(select 1 from public.job_lines where job_id = j.id and needs_review) then raise exception 'a line still needs checking'; end if;
  if exists(select 1 from public.torque_records where job_id = j.id and confirmed_by_tech is null) then raise exception 'confirm every torque value first'; end if;
  if j.invoice_no is null then
    update public.companies set next_invoice_no = next_invoice_no + 1 where id = j.company_id returning * into c;
    inv := c.invoice_prefix || (c.next_invoice_no - 1)::text;
  else inv := j.invoice_no; end if;
  perform set_config('treadfleet.approving', 'on', true);
  update public.jobs set status = 'sent', invoice_no = inv, approved_at = coalesce(approved_at, now()), approved_by = coalesce(approved_by, auth.uid()),
    sent_at = now(), due_at = now() + make_interval(days => f.terms_days), completed_at = coalesce(completed_at, now()) where id = j.id;
  perform set_config('treadfleet.approving', 'off', true);
  insert into public.audit_log(company_id, job_id, action, detail) values (j.company_id, j.id, 'invoice_sent', jsonb_build_object('invoice_no', inv, 'by', case when staff then 'office' else 'technician' end, 'to', f.ap_email));
  return inv;
end $$;

-- the jobs guard must also let send_invoice() move a job to sent
create or replace function public.jobs_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.company_id <> old.company_id or new.number <> old.number then raise exception 'job identity is fixed'; end if;
  if current_setting('treadfleet.approving', true) is distinct from 'on' then
    if new.invoice_no is distinct from old.invoice_no or new.approved_at is distinct from old.approved_at or new.approved_by is distinct from old.approved_by
       or new.sent_at is distinct from old.sent_at then
      raise exception 'invoices are approved only through approve_job() or send_invoice()';
    end if;
    if new.status in ('approved','sent','closed') and old.status not in ('approved','sent','closed') then
      raise exception 'invoices are approved only through approve_job() or send_invoice()';
    end if;
  end if;
  if not public.has_role(old.company_id, array['owner','office']) then
    if new.fleet_id is distinct from old.fleet_id or new.tech_user_id is distinct from old.tech_user_id or new.province <> old.province
       or (new.po is distinct from old.po and coalesce(trim(old.po), '') <> '') then
      raise exception 'technicians can only record the job (a PO can be filled in on site, never changed)';
    end if;
    if current_setting('treadfleet.approving', true) is distinct from 'on' and new.status not in ('dispatched','recorded','review') then
      raise exception 'technicians can only record the job';
    end if;
  end if;
  return new;
end $$;

revoke all on function public.decide_quote(uuid, boolean, text) from public, anon;
revoke all on function public.send_invoice(uuid) from public, anon;
grant execute on function public.decide_quote(uuid, boolean, text) to authenticated;
grant execute on function public.send_invoice(uuid) to authenticated;
