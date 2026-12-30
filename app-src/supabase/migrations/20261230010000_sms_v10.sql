-- TreadFleet v10: text messages (Twilio).
-- Each shop gets its own phone number. Fleets text it and the message lands in the Inbox; the office and techs send
-- job texts (dispatch, on the way, done, re-torque reminder). Only the server (sms functions, service role) sets the
-- number or writes the message log, so nobody can claim another shop's number or forge a message.

alter table public.companies add column sms_number text unique check (sms_number ~ '^\+1[0-9]{10}$');

create table public.sms_messages (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  peer text not null,                    -- the other phone number (E.164)
  body text not null,
  job_id uuid references public.jobs(id) on delete set null,
  kind text,                             -- dispatch | on_the_way | done | retorque | custom | inbound
  twilio_sid text unique, status text,
  created_by uuid, created_at timestamptz not null default now()
);
create index on public.sms_messages(company_id, created_at desc);
alter table public.sms_messages enable row level security;
create policy sms_staff_read on public.sms_messages for select to authenticated using (public.has_role(company_id, array['owner','office']));
revoke insert, update, delete on public.sms_messages from public, anon, authenticated;

create or replace function public.guard_sms_number() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') and new.sms_number is distinct from old.sms_number then
    raise exception 'the text number is set up through Settings → Text messages';
  end if;
  return new;
end $$;
create trigger companies_sms_guard before update on public.companies for each row execute function public.guard_sms_number();

do $$ begin
  if exists(select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'sms_messages') then
    alter publication supabase_realtime add table public.sms_messages;
  end if;
end $$;

-- for server functions acting for a user: "is the caller owner/office (with authenticator) in this company?"
create or replace function public.has_staff_access(p_company uuid, p_owner_only boolean default false) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(p_company, case when p_owner_only then array['owner'] else array['owner','office'] end);
$$;
revoke all on function public.has_staff_access(uuid, boolean) from public, anon;
grant execute on function public.has_staff_access(uuid, boolean) to authenticated;

-- push notifications: each phone that turned on job alerts. A user manages only their own subscriptions.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member(company_id));
revoke all on public.push_subscriptions from anon;
