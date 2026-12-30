-- v10 texts: app users cannot claim a number or forge/read other shops' messages.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select company_id as ca from public.members where user_id = auth.uid() limit 1 \gset
select set_config('test.ca', :'ca', false);
do $$ declare ok boolean := false; begin
  begin update public.companies set sms_number = '+14035550100' where id = current_setting('test.ca')::uuid; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user claimed a text number'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.sms_messages(company_id, direction, peer, body) values (current_setting('test.ca')::uuid, 'in', '+14035550199', 'forged'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: app user forged a text'; end if;
end $$;
reset role;
update public.companies set sms_number = '+14035550100' where id = current_setting('test.ca')::uuid;
insert into public.sms_messages(company_id, direction, peer, body, kind) values (current_setting('test.ca')::uuid, 'in', '+14035550199', 'Need a steer tire unit 42', 'inbound');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$ begin if (select count(*) from public.sms_messages) <> 1 then raise exception 'FAIL: owner cannot read own texts'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin if (select count(*) from public.sms_messages) <> 0 then raise exception 'FAIL: other shop reads texts'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin update public.companies set sms_number = '+14035550100' where id = (select company_id from public.members where user_id = auth.uid() limit 1); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: other shop took the number'; end if;
end $$;
do $$ begin if public.has_staff_access(current_setting('test.ca')::uuid) then raise exception 'FAIL: other shop has staff access'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$ begin if not public.has_staff_access(current_setting('test.ca')::uuid, true) then raise exception 'FAIL: owner lacks staff access'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
insert into public.push_subscriptions(company_id, endpoint, p256dh, auth) values (current_setting('test.ca')::uuid, 'https://push.example/a', 'k', 'a');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin if exists(select 1 from public.push_subscriptions) then raise exception 'FAIL: user sees another user''s push subscription'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.push_subscriptions(company_id, endpoint, p256dh, auth) values (current_setting('test.ca')::uuid, 'https://push.example/b', 'k', 'a'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: outsider subscribed to another company'; end if;
end $$;
reset role;
select 'ALL V10 RLS CHECKS PASSED' as result;
