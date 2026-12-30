-- TreadFleet v11: error monitoring without a third-party tracker (no customer data leaves Canada).
-- The app reports crashes here; the owner sees them in Settings; rows older than 30 days are purged.
create table public.client_errors (
  id bigint generated always as identity primary key,
  company_id uuid references public.companies(id) on delete cascade,
  user_id uuid default auth.uid(),
  at timestamptz not null default now(),
  message text not null check (length(message) between 1 and 500),
  stack text check (length(stack) <= 4000),
  route text check (length(route) <= 200),
  app_version text check (length(app_version) <= 40),
  user_agent text check (length(user_agent) <= 300)
);
create index on public.client_errors(company_id, at desc);
alter table public.client_errors enable row level security;
-- any signed-in user may report for their own company (or with no company yet, e.g. during sign-up)
create policy client_errors_report on public.client_errors for insert to authenticated
  with check (user_id = auth.uid() and (company_id is null or public.is_member(company_id)));
create policy client_errors_owner_read on public.client_errors for select to authenticated using (public.has_role(company_id, array['owner']));
revoke update, delete on public.client_errors from public, anon, authenticated;

-- flood guard: at most 30 reports per user per hour
create or replace function public.client_errors_rate() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.client_errors where user_id = new.user_id and at > now() - interval '1 hour') >= 30 then return null; end if;
  delete from public.client_errors where at < now() - interval '30 days';
  return new;
end $$;
create trigger client_errors_rate before insert on public.client_errors for each row execute function public.client_errors_rate();
