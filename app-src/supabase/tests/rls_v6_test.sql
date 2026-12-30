-- v6: second factor enforced in the database for owner/office. Users from the v2 suite: owner d0, tech d1, fleet d2.
-- 1. owner with password only (aal1): sees own membership, nothing else; cannot approve or receive
select set_config('test.aal', 'aal1', false);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
do $$ begin
  if (select count(*) from public.members where user_id = auth.uid()) < 1 then raise exception 'FAIL: owner cannot see own membership before code'; end if;
  if (select count(*) from public.companies) <> 0 then raise exception 'FAIL: aal1 owner reads company'; end if;
  if (select count(*) from public.price_items) <> 0 then raise exception 'FAIL: aal1 owner reads prices'; end if;
  if (select count(*) from public.jobs) <> 0 then raise exception 'FAIL: aal1 owner reads jobs'; end if;
  if (select count(*) from public.vendors) <> 0 then raise exception 'FAIL: aal1 owner reads vendors'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.approve_job((select id from public.jobs limit 1)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: aal1 owner approved a job'; end if;
end $$;
reset role;

-- 2. technician with password only still works (no second factor forced on techs)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
do $$ begin
  if (select count(*) from public.jobs) = 0 then raise exception 'FAIL: aal1 tech lost access to assigned jobs'; end if;
end $$;
reset role;

-- 3. fleet user sees their own membership row (was hidden before v6)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
set role authenticated;
do $$ begin
  if (select count(*) from public.members where user_id = auth.uid() and role = 'fleet') <> 1 then raise exception 'FAIL: fleet user cannot see own membership'; end if;
  if (select count(*) from public.members) <> 1 then raise exception 'FAIL: fleet user sees other members'; end if;
end $$;
reset role;

-- 4. owner after entering the code (aal2) has full access again
select set_config('test.aal', 'aal2', false);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
do $$ begin
  if (select count(*) from public.companies) = 0 then raise exception 'FAIL: aal2 owner cannot read company'; end if;
  if (select count(*) from public.jobs) = 0 then raise exception 'FAIL: aal2 owner cannot read jobs'; end if;
end $$;
reset role;
select 'ALL V6 RLS CHECKS PASSED' as result;
