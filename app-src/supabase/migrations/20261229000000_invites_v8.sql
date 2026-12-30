-- TreadFleet v8: invitations. The owner/office invites a technician, office person or fleet contact by email.
-- The invitee signs in with that email (magic link from the invite-member function) and accepts; only then do they get a membership.
-- emails of signed-up users, readable only by security-definer functions (never exposed through the API)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create or replace view private.user_emails as select id, lower(email) as email from auth.users;
revoke all on private.user_emails from public, anon, authenticated;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  role text not null check (role in ('office','tech','fleet')),
  fleet_id uuid references public.fleets(id) on delete cascade,
  tech_id uuid references public.technicians(id) on delete set null,
  display_name text check (length(display_name) <= 80),
  invited_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz, accepted_by uuid, revoked_at timestamptz,
  check ((role = 'fleet') = (fleet_id is not null)),
  check (role = 'tech' or tech_id is null)
);
create unique index invitations_open on public.invitations(company_id, email) where accepted_at is null and revoked_at is null;
alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
grant select on public.invitations to authenticated;
-- owner/office see their company's invites; the invitee sees invites addressed to their own verified email
create policy invitations_staff on public.invitations for select to authenticated using (public.has_role(company_id, array['owner','office']));
create policy invitations_mine on public.invitations for select to authenticated using (email = lower(coalesce(auth.jwt() ->> 'email', '')));

-- create: owner may invite any role; office may invite tech and fleet only (not more office staff)
create or replace function public.create_invite(p_company uuid, p_email text, p_role text, p_fleet uuid default null, p_tech uuid default null, p_name text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_email text := lower(trim(p_email));
begin
  if not public.has_role(p_company, array['owner','office']) then raise exception 'not allowed'; end if;
  if p_role = 'office' and not public.has_role(p_company, array['owner']) then raise exception 'only the owner can invite office staff'; end if;
  if p_fleet is not null and not exists(select 1 from public.fleets where id = p_fleet and company_id = p_company) then raise exception 'unknown fleet'; end if;
  if p_tech is not null and not exists(select 1 from public.technicians where id = p_tech and company_id = p_company) then raise exception 'unknown technician'; end if;
  if exists(select 1 from public.members m join private.user_emails e on e.id = m.user_id where m.company_id = p_company and e.email = v_email) then raise exception 'already a member'; end if;
  update public.invitations set revoked_at = now() where company_id = p_company and email = v_email and accepted_at is null and revoked_at is null;
  insert into public.invitations(company_id, email, role, fleet_id, tech_id, display_name) values (p_company, v_email, p_role, p_fleet, p_tech, nullif(trim(p_name), '')) returning id into v_id;
  return v_id;
end $$;

create or replace function public.revoke_invite(p_invite uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update public.invitations set revoked_at = now()
   where id = p_invite and accepted_at is null and revoked_at is null and public.has_role(company_id, array['owner','office']);
  if not found then raise exception 'invite not found'; end if;
end $$;

-- accept: the signed-in user's verified email must match; one use; not expired or revoked
create or replace function public.accept_invite(p_invite uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare i public.invitations; v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or v_email = '' then raise exception 'sign in first'; end if;
  select * into i from public.invitations where id = p_invite for update;
  if not found or i.email <> v_email then raise exception 'this invite is for a different email'; end if;
  if i.accepted_at is not null then raise exception 'invite already used'; end if;
  if i.revoked_at is not null or i.expires_at < now() then raise exception 'invite expired, ask for a new one'; end if;
  insert into public.members(company_id, user_id, role, fleet_id, display_name) values (i.company_id, auth.uid(), i.role, i.fleet_id, i.display_name)
    on conflict (company_id, user_id) do nothing;
  if i.tech_id is not null then update public.technicians set user_id = auth.uid() where id = i.tech_id and user_id is null; end if;
  update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = i.id;
  return i.company_id;
end $$;

-- owner removes a person (never themselves); office may remove techs and fleet contacts
create or replace function public.remove_member(p_company uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare r text;
begin
  select role into r from public.members where company_id = p_company and user_id = p_user;
  if r is null then raise exception 'not a member'; end if;
  if p_user = auth.uid() then raise exception 'you cannot remove yourself'; end if;
  if r = 'owner' then raise exception 'the owner cannot be removed'; end if;
  if not (public.has_role(p_company, array['owner']) or (r in ('tech','fleet') and public.has_role(p_company, array['office']))) then raise exception 'not allowed'; end if;
  delete from public.members where company_id = p_company and user_id = p_user;
  update public.technicians set user_id = null where company_id = p_company and user_id = p_user;
end $$;

-- staff list for the Team page (owner/office only)
create or replace function public.company_members(p_company uuid) returns table(user_id uuid, role text, fleet_id uuid, display_name text, email text)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.role, m.fleet_id, m.display_name, e.email from public.members m left join private.user_emails e on e.id = m.user_id
   where m.company_id = p_company and public.has_role(p_company, array['owner','office']) $$;

revoke all on function public.create_invite(uuid, text, text, uuid, uuid, text), public.revoke_invite(uuid), public.accept_invite(uuid), public.remove_member(uuid, uuid), public.company_members(uuid) from public, anon;
grant execute on function public.create_invite(uuid, text, text, uuid, uuid, text), public.revoke_invite(uuid), public.accept_invite(uuid), public.remove_member(uuid, uuid), public.company_members(uuid) to authenticated;
