-- TreadFleet v9: online payments (Stripe Connect) + live updates.
-- Each shop connects its own Stripe account; fleets pay the invoice by card from a link in the email or portal.
-- Card payments are recorded only by the stripe-webhook function (service role) after Stripe confirms them.

alter table public.companies add column stripe_account_id text check (stripe_account_id ~ '^acct_[A-Za-z0-9]+$');
alter table public.companies add column stripe_charges_enabled boolean not null default false;
alter table public.jobs add column pay_url text check (pay_url ~ '^https://');
alter table public.payments add column source text not null default 'manual' check (source in ('manual','stripe'));
create unique index payments_stripe_ref on public.payments(ref) where source = 'stripe';

-- the app may not set Stripe fields or fake a Stripe payment; only the service role (webhook / functions) can
create or replace function public.guard_stripe_fields() returns trigger language plpgsql as $$
begin
  -- signed-in app users run as 'authenticated'; the webhook runs as 'service_role'; migrations as 'postgres'
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if TG_TABLE_NAME = 'companies' then
    if new.stripe_account_id is distinct from old.stripe_account_id or new.stripe_charges_enabled is distinct from old.stripe_charges_enabled then
      raise exception 'Stripe settings are changed by the Stripe connection only'; end if;
  elsif TG_TABLE_NAME = 'jobs' then
    if (TG_OP = 'UPDATE' and new.pay_url is distinct from old.pay_url) or (TG_OP = 'INSERT' and new.pay_url is not null) then
      raise exception 'payment links are created by the server'; end if;
  elsif TG_TABLE_NAME = 'payments' then
    if new.source = 'stripe' then raise exception 'card payments are recorded by Stripe only'; end if;
  end if;
  return new;
end $$;
create trigger companies_stripe_guard before update on public.companies for each row execute function public.guard_stripe_fields();
create trigger jobs_pay_url_guard before insert or update on public.jobs for each row execute function public.guard_stripe_fields();
create trigger payments_source_guard before insert or update on public.payments for each row execute function public.guard_stripe_fields();

-- live updates: add company tables to the realtime feed (RLS still decides who hears what)
do $$ declare t text; begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['jobs','job_lines','quotes','service_requests','units','tires','technicians','purchase_orders','payments','dvirs'] loop
      if not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- server-only steps (Stripe functions run as service_role). They pass the job guard the same way approve_job() does.
create or replace function public.server_set_pay_url(p_job uuid, p_url text) returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('treadfleet.approving', 'on', true);
  update public.jobs set pay_url = p_url where id = p_job and status in ('approved','sent');
end $$;

-- records a confirmed card payment once (unique Stripe reference) and closes the invoice
create or replace function public.server_record_card_payment(p_company uuid, p_job uuid, p_amount integer, p_ref text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from public.jobs where id = p_job and company_id = p_company) then raise exception 'job not in company'; end if;
  insert into public.payments(company_id, job_id, amount_cents, method, ref, source) values (p_company, p_job, p_amount, 'card', p_ref, 'stripe')
    on conflict (ref) where source = 'stripe' do nothing;
  if not found then return false; end if;
  perform set_config('treadfleet.approving', 'on', true);
  update public.jobs set paid_at = now(), status = 'closed' where id = p_job and status in ('approved','sent');
  return true;
end $$;

revoke all on function public.server_set_pay_url(uuid, text), public.server_record_card_payment(uuid, uuid, integer, text) from public, anon, authenticated;
do $$ begin
  if exists(select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.server_set_pay_url(uuid, text), public.server_record_card_payment(uuid, uuid, integer, text) to service_role;
  end if;
end $$;

-- national accounts: contract prices per fleet and monthly statement billing (terms_days exists since v2)
alter table public.fleets add column contract_prices jsonb not null default '{}'::jsonb check (jsonb_typeof(contract_prices) = 'object');
alter table public.fleets add column billing text not null default 'per_job' check (billing in ('per_job','monthly'));

-- QuickBooks Online connection (tokens) and what has been pushed. No policies: only the server (service role) reads or
-- writes these; the app sees connection status through qbo_status().
create table public.qbo_connections (
  company_id uuid primary key references public.companies(id) on delete cascade,
  realm_id text not null, access_token text not null, refresh_token text not null,
  access_expires_at timestamptz not null, refresh_expires_at timestamptz,
  connected_at timestamptz not null default now(), last_sync_at timestamptz, last_sync_result jsonb
);
create table public.qbo_links (
  company_id uuid not null references public.companies(id) on delete cascade,
  kind text not null check (kind in ('customer','invoice','payment','item','taxcode')),
  local_id text not null, qbo_id text not null, synced_at timestamptz not null default now(),
  primary key (company_id, kind, local_id)
);
alter table public.qbo_connections enable row level security;
alter table public.qbo_links enable row level security;
revoke all on public.qbo_connections, public.qbo_links from public, anon, authenticated;

create or replace function public.qbo_status(p_company uuid) returns table(connected boolean, realm_id text, connected_at timestamptz, last_sync_at timestamptz, last_sync_result jsonb, invoices_synced bigint)
language sql stable security definer set search_path = public as $$
  select c.company_id is not null, c.realm_id, c.connected_at, c.last_sync_at, c.last_sync_result,
         (select count(*) from public.qbo_links l where l.company_id = p_company and l.kind = 'invoice')
  from (select 1) one left join public.qbo_connections c on c.company_id = p_company
  where public.has_role(p_company, array['owner','office']);
$$;
create or replace function public.qbo_disconnect(p_company uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(p_company, array['owner']) then raise exception 'only the owner can disconnect QuickBooks'; end if;
  delete from public.qbo_connections where company_id = p_company;
end $$;
revoke all on function public.qbo_status(uuid), public.qbo_disconnect(uuid) from public, anon;
grant execute on function public.qbo_status(uuid), public.qbo_disconnect(uuid) to authenticated;
