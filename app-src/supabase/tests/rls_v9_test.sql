-- v9 payments guard: app users cannot connect a fake Stripe account, set pay links or record card payments.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select company_id as ca from public.members where user_id = auth.uid() limit 1 \gset
select set_config('test.ca', :'ca', false);
do $$ declare ok boolean := false; begin
  begin update public.companies set stripe_account_id = 'acct_FAKE123' where id = current_setting('test.ca')::uuid; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user set a Stripe account'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin update public.companies set stripe_charges_enabled = true where id = current_setting('test.ca')::uuid; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user enabled charges'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin update public.jobs set pay_url = 'https://evil.example/pay' where company_id = current_setting('test.ca')::uuid; exception when others then ok := true; end;
  if not ok and exists(select 1 from public.jobs where pay_url is not null) then raise exception 'FAIL: app user set a pay link'; end if;
end $$;
do $$ declare ok boolean := false; j uuid; begin
  select id into j from public.jobs where company_id = current_setting('test.ca')::uuid limit 1;
  if j is null then return; end if;
  begin insert into public.payments(company_id, job_id, amount_cents, method, ref, source) values (current_setting('test.ca')::uuid, j, 100, 'card', 'pi_fake', 'stripe'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user recorded a Stripe payment'; end if;
end $$;
-- normal edits still work
update public.companies set phone = '403-555-0100' where id = current_setting('test.ca')::uuid;
reset role;
-- the server (not an app user) can set them
update public.companies set stripe_account_id = 'acct_REAL123', stripe_charges_enabled = true where id = current_setting('test.ca')::uuid;
do $$ begin if (select stripe_account_id from public.companies where id = current_setting('test.ca')::uuid) <> 'acct_REAL123' then raise exception 'FAIL: server could not set Stripe account'; end if; end $$;

-- app users cannot call the server-only functions
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$ declare ok boolean := false; begin
  begin perform public.server_record_card_payment(current_setting('test.ca')::uuid, gen_random_uuid(), 100, 'pi_x'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user called server_record_card_payment'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.server_set_pay_url(gen_random_uuid(), 'https://evil.example'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user called server_set_pay_url'; end if;
end $$;
reset role;
-- the server records a payment once and closes a sent invoice
do $$ declare j uuid; first boolean; again boolean; begin
  select id into j from public.jobs where company_id = current_setting('test.ca')::uuid limit 1;
  if j is null then raise exception 'FAIL: no job to test with'; end if;
  perform set_config('treadfleet.approving', 'on', true);
  update public.jobs set status = 'sent' where id = j;
  perform set_config('treadfleet.approving', 'off', true);
  first := public.server_record_card_payment(current_setting('test.ca')::uuid, j, 5000, 'pi_test_1');
  again := public.server_record_card_payment(current_setting('test.ca')::uuid, j, 5000, 'pi_test_1');
  if not first or again then raise exception 'FAIL: payment not recorded exactly once'; end if;
  if (select status from public.jobs where id = j) <> 'closed' then raise exception 'FAIL: paid invoice not closed'; end if;
end $$;

-- QuickBooks tokens are invisible to app users; status only for staff
reset role;
insert into public.qbo_connections(company_id, realm_id, access_token, refresh_token, access_expires_at) values (current_setting('test.ca')::uuid, '9130', 'secret-access', 'secret-refresh', now() + interval '1 hour');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$ declare ok boolean := false; begin
  begin perform 1 from public.qbo_connections; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user can read QuickBooks tokens'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.qbo_links(company_id, kind, local_id, qbo_id) values (current_setting('test.ca')::uuid, 'invoice', 'x', '1'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user can write QuickBooks links'; end if;
end $$;
do $$ begin
  if not (select connected from public.qbo_status(current_setting('test.ca')::uuid)) then raise exception 'FAIL: owner cannot see QuickBooks status'; end if;
end $$;
reset role;
-- another company's owner sees nothing
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin
  if exists(select 1 from public.qbo_status(current_setting('test.ca')::uuid)) then raise exception 'FAIL: stranger sees QuickBooks status'; end if;
end $$;
reset role;
select 'ALL V9 RLS CHECKS PASSED' as result;
