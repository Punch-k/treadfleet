-- TreadFleet v6: the database itself requires the second factor for owners and office staff.
-- A stolen password alone (session at aal1) can no longer read prices, invoices or customers, or approve anything.
-- Technicians and fleet users are not forced to use a second factor (they may add one).
create or replace function public.mfa_ok() returns boolean language sql stable as
$$ select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' $$;

create or replace function public.is_member(c uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.members m where m.company_id = c and m.user_id = auth.uid()
                 and m.role in ('owner','office','tech') and (m.role = 'tech' or public.mfa_ok())) $$;

create or replace function public.has_role(c uuid, roles text[]) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from public.members m where m.company_id = c and m.user_id = auth.uid()
                 and m.role = any(roles) and (m.role not in ('owner','office') or public.mfa_ok())) $$;

-- Everyone can always read their own membership row (the app needs it to decide: enter code, set up, or open).
-- Before this, fleet users could not see their own row at all.
create policy members_self_read on public.members for select to authenticated using (user_id = auth.uid());

revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;
