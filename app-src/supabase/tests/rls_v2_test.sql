-- v2 security: fleet portal users see only their own fleet; technicians send invoices from the truck.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
select public.create_company('Lakeside Tire', 'ON', 'Owner D') as cd \gset
insert into public.members(company_id, user_id, role, display_name) values (:'cd', '00000000-0000-0000-0000-0000000000d1', 'tech', 'Luc');
insert into public.fleets(company_id, name, po_required, ap_email) values (:'cd', 'Fleet One', true, 'ap@one.example') returning id as f1 \gset
insert into public.fleets(company_id, name, po_required) values (:'cd', 'Fleet Two', false) returning id as f2 \gset
insert into public.members(company_id, user_id, role, display_name, fleet_id) values (:'cd', '00000000-0000-0000-0000-0000000000d2', 'fleet', 'Fleet One AP', :'f1');
insert into public.price_items(company_id, kind, code, description, size, unit, price_cents) values (:'cd', 'tire', 'D1', '11R22.5 drive', '11R22.5', 'each', 58900);
insert into public.units(company_id, fleet_id, number, kind, config, mount) values (:'cd', :'f1', '101', 'tractor', 'tractor_6x4', 'hub-piloted-m22');
insert into public.units(company_id, fleet_id, number, kind, config) values (:'cd', :'f2', '201', 'tractor', 'tractor_6x4');
insert into public.jobs(company_id, number, fleet_id, unit, province, tech_user_id, status) values (:'cd', 2001, :'f1', '101', 'ON', '00000000-0000-0000-0000-0000000000d1', 'dispatched') returning id as j1 \gset
insert into public.jobs(company_id, number, fleet_id, unit, province, status) values (:'cd', 2002, :'f2', '201', 'ON', 'new') returning id as j2 \gset
insert into public.quotes(company_id, number, fleet_id, title, province, status) values (:'cd', 501, :'f1', 'Drive set', 'ON', 'sent') returning id as q1 \gset
insert into public.quotes(company_id, number, fleet_id, title, province, status) values (:'cd', 502, :'f1', 'Draft idea', 'ON', 'draft');
insert into public.quotes(company_id, number, fleet_id, title, province, status) values (:'cd', 503, :'f2', 'Other fleet', 'ON', 'sent') returning id as q3 \gset
reset role;

-- 1. fleet user sees only Fleet One's records: no prices, no staff, no other fleet, no drafts
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
set role authenticated;
do $$ begin
  if (select count(*) from public.units) <> 1 then raise exception 'FAIL: fleet user should see exactly its 1 unit'; end if;
  if (select count(*) from public.jobs) <> 1 then raise exception 'FAIL: fleet user should see only its job'; end if;
  if (select count(*) from public.fleets) <> 1 then raise exception 'FAIL: fleet user sees other fleets'; end if;
  if (select count(*) from public.price_items) <> 0 then raise exception 'FAIL: fleet user sees the price list'; end if;
  if (select count(*) from public.members where user_id is distinct from auth.uid()) <> 0 then raise exception 'FAIL: fleet user sees staff'; end if;
  if (select count(*) from public.quotes) <> 1 then raise exception 'FAIL: fleet user should see only its sent quote'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.jobs(company_id, number, province) values ((select company_id from public.units limit 1), 9999, 'ON'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet user created a job'; end if;
end $$;
insert into public.service_requests(company_id, fleet_id, channel, body) values (:'cd', :'f1', 'portal', 'Steer flat on 401');
do $$ declare ok boolean := false; begin
  begin insert into public.service_requests(company_id, fleet_id, channel, body) values ((select company_id from public.units limit 1), (select id from public.fleets limit 1), 'sms', 'spoofed channel'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet user faked a non-portal request'; end if;
end $$;
select public.decide_quote(:'q1', true, 'go ahead') as d1 \gset
do $$ declare ok boolean := false; begin
  begin perform public.decide_quote((select id from public.quotes where number = 503), true); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet user decided another fleet quote'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.send_invoice((select id from public.jobs limit 1)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet user sent an invoice'; end if;
end $$;
reset role;

-- 2. tech records the job, fills the missing PO, confirms torque and sends the invoice from the truck
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
update public.jobs set transcript = 'Unit 101 drive right outer', status = 'recorded', po = '55501' where id = :'j1';
insert into public.job_lines(job_id, company_id, description, qty, unit_price_cents) values (:'j1', :'cd', '11R22.5 drive', 1, 58900);
insert into public.torque_records(job_id, company_id, axle, axle_no, side, pos, value_ft_lb) values (:'j1', :'cd', 'drive', 1, 'right', 'outer', 475) returning id as t1 \gset
do $$ declare ok boolean := false; begin
  begin perform public.send_invoice((select id from public.jobs where number = 2001)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: invoice sent before torque was confirmed'; end if;
end $$;
update public.torque_records set confirmed_by_tech = now() where id = :'t1';
select public.send_invoice(:'j1') as inv1 \gset
do $$ begin
  if (select status from public.jobs where number = 2001) <> 'sent' then raise exception 'FAIL: job not sent'; end if;
  if (select invoice_no from public.jobs where number = 2001) <> 'INV-1001' then raise exception 'FAIL: invoice number from the truck'; end if;
  if (select due_at from public.jobs where number = 2001) is null then raise exception 'FAIL: no due date'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin update public.jobs set po = 'CHANGED' where number = 2001; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: tech overwrote a PO'; end if;
end $$;
reset role;

-- 3. the owner can switch off sending from the truck; then the tech cannot send
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
update public.companies set tech_sends_invoice = false where id = :'cd';
update public.jobs set tech_user_id = '00000000-0000-0000-0000-0000000000d1', status = 'dispatched' where id = :'j2';
insert into public.job_lines(job_id, company_id, description, qty, unit_price_cents) values (:'j2', :'cd', 'Road call', 1, 9500);
do $$ begin
  if not exists(select 1 from public.audit_log where action = 'invoice_sent') then raise exception 'FAIL: invoice_sent not audited'; end if;
  if (select status from public.quotes where number = 501) <> 'approved' then raise exception 'FAIL: quote decision not saved'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
do $$ declare ok boolean := false; begin
  begin perform public.send_invoice((select id from public.jobs where number = 2002)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: tech sent an invoice while the setting is off'; end if;
end $$;
reset role;
select 'ALL V2 RLS CHECKS PASSED' as result;
