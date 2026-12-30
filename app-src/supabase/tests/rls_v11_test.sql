-- v11: error reports are write-only for members, readable only by the owner, capped per user.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
select company_id as ca from public.members where user_id = auth.uid() limit 1 \gset
select set_config('test.ca', :'ca', false);
insert into public.client_errors(company_id, message) values (current_setting('test.ca')::uuid, 'boom');
do $$ begin if (select count(*) from public.client_errors) <> 1 then raise exception 'FAIL: owner cannot read own error reports'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin update public.client_errors set message = 'x'; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: error reports can be edited'; end if;
end $$;
do $$ begin for i in 1..40 loop insert into public.client_errors(company_id, message) values (current_setting('test.ca')::uuid, 'flood'); end loop; end $$;
do $$ begin if (select count(*) from public.client_errors) > 30 then raise exception 'FAIL: flood guard'; end if; end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
set role authenticated;
do $$ begin if exists(select 1 from public.client_errors) then raise exception 'FAIL: other shop reads error reports'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin insert into public.client_errors(company_id, message) values (current_setting('test.ca')::uuid, 'spoof'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: outsider reports into another company'; end if;
end $$;
reset role;
select 'ALL V11 RLS CHECKS PASSED' as result;
