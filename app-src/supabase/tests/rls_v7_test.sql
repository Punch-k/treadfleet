-- v7 tires. Users from v2: owner d0, tech d1, fleet d2 (Fleet One owns unit 101).
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
select id as u101 from public.units where number = '101' \gset
select id as u201 from public.units where number = '201' \gset
insert into public.tires(company_id, dot, brand, size, cost_cents, status, fleet_id, unit_id, pos_key, mounted_km) values (:'cd', 'DOT B61XABC2321', 'Michelin', '11R22.5', 68000, 'mounted', :'f1', :'u101', 'steer1-L', 100000) returning id as t1 \gset
insert into public.tires(company_id, dot, brand, size, cost_cents) values (:'cd', 'DOT YN2VHRT4025', 'Bridgestone', '11R22.5', 64000) returning id as t2 \gset
insert into public.tires(company_id, dot, brand, size, cost_cents, status, fleet_id, unit_id, pos_key) values (:'cd', 'DOT PJ7HL0P0124', 'Goodyear', '11R22.5', 62000, 'mounted', :'f2', :'u201', 'steer1-L');
do $$ declare ok boolean := false; begin
  begin insert into public.tires(company_id, dot, brand, size, cost_cents) values ((select company_id from public.units limit 1), 'DOT B61XABC2321', 'Dup', '11R22.5', 1); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: same DOT registered twice'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.tires(company_id, dot, brand, size, cost_cents) values ((select company_id from public.units limit 1), 'DOT B61XABC5921', 'Bad', '11R22.5', 1); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: impossible DOT week accepted'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin update public.tires set status = 'mounted', unit_id = (select id from public.units where number = '101'), pos_key = 'steer1-L', fleet_id = (select fleet_id from public.units where number = '101') where dot = 'DOT YN2VHRT4025'; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: two tires mounted on one position'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin update public.tires set status = 'mounted' where dot = 'DOT YN2VHRT4025'; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: mounted tire with no position'; end if;
end $$;
reset role;

-- technician: swaps a tire, cannot change its cost
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
update public.tires set status = 'removed', unit_id = null, pos_key = null, fleet_id = fleet_id, km_run = 150000 where id = :'t1';
update public.tires set status = 'mounted', unit_id = :'u101', pos_key = 'steer1-L', fleet_id = :'f1', mounted_km = 250000 where id = :'t2';
do $$ declare ok boolean := false; begin
  begin update public.tires set cost_cents = 1 where dot = 'DOT YN2VHRT4025'; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: technician changed a tire cost'; end if;
end $$;
reset role;

-- fleet user: sees only its own fleet's tires, cannot write
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
set role authenticated;
do $$ begin
  if (select count(*) from public.tires) <> 2 then raise exception 'FAIL: fleet tire visibility (expected its 2 tires)'; end if;
  if exists(select 1 from public.tires where dot = 'DOT PJ7HL0P0124') then raise exception 'FAIL: fleet sees another fleet''s tire'; end if;
end $$;
do $$ declare n int; begin
  update public.tires set tread32 = 1; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: fleet user edited tires'; end if;
end $$;
reset role;

-- other company sees nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin if (select count(*) from public.tires) <> 0 then raise exception 'FAIL: other company sees tires'; end if; end $$;
reset role;

-- owner can delete a tire; technician cannot
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
do $$ declare ok boolean := false; begin
  begin delete from public.tires where dot = 'DOT PJ7HL0P0124'; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: technician deleted a tire'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
delete from public.tires where dot = 'DOT PJ7HL0P0124';
do $$ begin if exists(select 1 from public.tires where dot = 'DOT PJ7HL0P0124') then raise exception 'FAIL: owner could not delete a tire'; end if; end $$;
reset role;
select 'ALL V7 RLS CHECKS PASSED' as result;
