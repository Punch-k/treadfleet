-- v3 security: fleet operations data. Reuses the v2 company (Lakeside Tire): owner d0, tech d1, fleet user d2 (Fleet One).
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
select id as u101 from public.units where number = '101' \gset
select id as u201 from public.units where number = '201' \gset
select id as pi1 from public.price_items where code = 'D1' \gset
insert into public.bays(company_id, name) values (:'cd', 'Bay 1');
insert into public.pm_schedules(company_id, fleet_id, unit_id, task, every_km) values (:'cd', :'f1', :'u101', 'Tire rotation', 40000);
insert into public.pm_schedules(company_id, fleet_id, unit_id, task, every_days) values (:'cd', :'f2', :'u201', 'Torque audit', 90);
insert into public.vendors(company_id, name, lead_days) values (:'cd', 'Tire Wholesale Inc', 2) returning id as v1 \gset
insert into public.vendor_prices(company_id, vendor_id, price_item_id, cost_cents) values (:'cd', :'v1', :'pi1', 41000);
insert into public.purchase_orders(company_id, number, vendor_id) values (:'cd', 7001, :'v1') returning id as po1 \gset
insert into public.po_lines(company_id, po_id, price_item_id, qty, cost_cents, location) values (:'cd', :'po1', :'pi1', 6, 41000, 'Shop');
insert into public.drivers(company_id, fleet_id, name) values (:'cd', :'f1', 'R. Singh') returning id as dr1 \gset
insert into public.drivers(company_id, fleet_id, name) values (:'cd', :'f2', 'K. Osei');
insert into public.fuel_entries(company_id, fleet_id, unit_id, litres, cents, odometer_km, card_last4) values (:'cd', :'f2', :'u201', 410.5, 61200, 512000, '4242');
insert into public.geofences(company_id, fleet_id, name, lat, lng, radius_km, kind) values (:'cd', :'f1', 'Fleet One yard', 43.6, -79.6, 0.5, 'yard');
reset role;

-- 1. integrity: a unit of another fleet, or a full card number, is refused even for the owner
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
do $$ declare ok boolean := false; begin
  begin insert into public.pm_schedules(company_id, fleet_id, unit_id, task, every_km) values ((select company_id from public.units where number = '101'), (select fleet_id from public.units where number = '101'), (select id from public.units where number = '201'), 'cross-fleet', 1000); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: schedule linked to a unit of another fleet'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.fuel_entries(company_id, fleet_id, unit_id, litres, cents, odometer_km, card_last4) values ((select company_id from public.units where number = '201'), (select fleet_id from public.units where number = '201'), (select id from public.units where number = '201'), 100, 15000, 512500, '4111111111111111'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: full card number stored'; end if;
end $$;
-- 2. receiving a PO adds stock once, records the move and is audited; receiving twice fails
select public.receive_po(:'po1') as received \gset
do $$ begin
  if (select qty from public.stock_levels where location = 'Shop' and price_item_id = (select id from public.price_items where code = 'D1')) <> 6 then raise exception 'FAIL: stock not received'; end if;
  if not exists(select 1 from public.stock_moves where reason = 'received' and qty = 6) then raise exception 'FAIL: no received move'; end if;
  if not exists(select 1 from public.audit_log where action = 'po_received') then raise exception 'FAIL: receipt not audited'; end if;
  if not exists(select 1 from public.audit_log where action = 'vendor_prices_insert') then raise exception 'FAIL: cost price not audited'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.receive_po((select id from public.purchase_orders where number = 7001)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: PO received twice'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin update public.purchase_orders set status = 'received' where number = 7001; exception when others then ok := true; end;
  if (select received_by from public.purchase_orders where number = 7001) is null then raise exception 'FAIL: receipt not attributed'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.po_lines(company_id, po_id, price_item_id, qty, cost_cents, location) values ((select company_id from public.purchase_orders where number = 7001), (select id from public.purchase_orders where number = 7001), (select id from public.price_items where code = 'D1'), 1, 1, 'Shop'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: line added to a received PO'; end if;
end $$;
reset role;

-- 3. technician: no costs, no driver/fuel/incident data; logs only their own time on open jobs
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
set role authenticated;
do $$ begin
  if (select count(*) from public.vendors) <> 0 then raise exception 'FAIL: tech sees vendors'; end if;
  if (select count(*) from public.vendor_prices) <> 0 then raise exception 'FAIL: tech sees cost prices'; end if;
  if (select count(*) from public.purchase_orders) <> 0 then raise exception 'FAIL: tech sees POs'; end if;
  if (select count(*) from public.drivers) <> 0 then raise exception 'FAIL: tech sees drivers'; end if;
  if (select count(*) from public.fuel_entries) <> 0 then raise exception 'FAIL: tech sees fuel'; end if;
  if (select count(*) from public.pm_schedules) <> 2 then raise exception 'FAIL: tech should see PM schedules'; end if;
end $$;
insert into public.time_entries(company_id, job_id, task) values (:'cd', :'j2', 'mount') returning id as te1 \gset
do $$ declare ok boolean := false; begin
  begin insert into public.time_entries(company_id, job_id, user_id, task) values ((select company_id from public.jobs where number = 2002), (select id from public.jobs where number = 2002), '00000000-0000-0000-0000-0000000000d0', 'forged'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: tech logged time as someone else'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.time_entries(company_id, job_id, task) values ((select company_id from public.jobs where number = 2001), (select id from public.jobs where number = 2001), 'late'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: time logged on an invoiced job'; end if;
end $$;
update public.time_entries set ended_at = started_at + interval '40 minutes' where id = :'te1';
reset role;

-- 4. fleet user: sees only its own fleet's data, files an inspection, cannot reach costs or another fleet's unit
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
set role authenticated;
do $$ begin
  if (select count(*) from public.drivers) <> 1 then raise exception 'FAIL: fleet sees other fleets drivers'; end if;
  if (select count(*) from public.fuel_entries) <> 0 then raise exception 'FAIL: fleet sees other fleets fuel'; end if;
  if (select count(*) from public.pm_schedules) <> 1 then raise exception 'FAIL: fleet should see only its schedule'; end if;
  if (select count(*) from public.geofences) <> 1 then raise exception 'FAIL: fleet geofences'; end if;
  if (select count(*) from public.vendors) + (select count(*) from public.purchase_orders) + (select count(*) from public.vendor_prices) <> 0 then raise exception 'FAIL: fleet sees costs'; end if;
  if (select count(*) from public.time_entries) <> 0 then raise exception 'FAIL: fleet sees technician time'; end if;
end $$;
insert into public.dvirs(company_id, fleet_id, unit_id, driver_name, items) values (:'cd', :'f1', :'u101', 'R. Singh', '[{"item":"Steer tire left","ok":false,"note":"cut sidewall"},{"item":"Lights","ok":true}]') returning id as dv1 \gset
insert into public.fuel_entries(company_id, fleet_id, unit_id, litres, cents, odometer_km, card_last4) values (:'cd', :'f1', :'u101', 380, 57000, 401000, '1881');
do $$ declare ok boolean := false; begin
  begin insert into public.dvirs(company_id, fleet_id, unit_id, driver_name, items) values ((select company_id from public.units limit 1), (select fleet_id from public.units limit 1), (select id from public.units where number = '201' union all select gen_random_uuid() limit 1), 'spoof', '[]'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet filed an inspection on another fleet unit'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.drivers(company_id, fleet_id, name) values ((select company_id from public.fleets limit 1), (select id from public.fleets where name = 'Fleet Two' union all select gen_random_uuid() limit 1), 'spoof'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet added a driver to another fleet'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.convert_dvir((select id from public.dvirs limit 1)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: fleet converted an inspection itself'; end if;
end $$;
reset role;

-- 5. office converts the inspection into a service request, exactly once
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d0');
set role authenticated;
select public.convert_dvir(:'dv1') as req \gset
do $$ begin
  if (select status from public.dvirs where driver_name = 'R. Singh' and items @> '[{"ok":false}]') <> 'converted' then raise exception 'FAIL: inspection not converted'; end if;
  if not exists(select 1 from public.service_requests where body like 'Inspection defects%cut sidewall%') then raise exception 'FAIL: no service request from inspection'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.convert_dvir((select id from public.dvirs where status = 'converted' limit 1)); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: inspection converted twice'; end if;
end $$;
reset role;

-- 6. another company's owner sees none of it; anonymous users see nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin
  if (select count(*) from public.vendors) + (select count(*) from public.drivers) + (select count(*) from public.fuel_entries) + (select count(*) from public.dvirs) + (select count(*) from public.time_entries) <> 0 then raise exception 'FAIL: other company sees fleet ops data'; end if;
end $$;
reset role;
set role anon;
do $$ begin
  begin
    if (select count(*) from public.drivers) <> 0 then raise exception 'FAIL: anon sees drivers'; end if;
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'ALL V3 RLS CHECKS PASSED' as result;
