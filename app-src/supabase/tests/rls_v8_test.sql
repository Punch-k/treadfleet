-- v8 invitations. Owner A (…0a) and tech A (…0b?) from rls_test; new people e1 (invited tech), e2 (stranger).
reset role;
insert into auth.users values ('00000000-0000-0000-0000-0000000000e1', 'newtech@example.ca'), ('00000000-0000-0000-0000-0000000000e2', 'stranger@example.ca');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select set_config('test.email', 'ownera@example.ca', false);
set role authenticated;
select company_id as ca from public.members where user_id = auth.uid() limit 1 \gset
select public.create_invite(:'ca', 'NewTech@Example.ca', 'tech', null, null, 'New Tech') as inv \gset
select set_config('test.inv', :'inv', false);
do $$ begin if (select count(*) from public.invitations) <> 1 then raise exception 'FAIL: owner cannot see own invite'; end if; end $$;
do $$ begin if (select email from public.invitations) <> 'newtech@example.ca' then raise exception 'FAIL: email not normalised'; end if; end $$;
reset role;

-- stranger: cannot see, accept or create invites
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select set_config('test.email', 'stranger@example.ca', false);
set role authenticated;
do $$ begin if (select count(*) from public.invitations) <> 0 then raise exception 'FAIL: stranger sees invites'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin perform public.accept_invite(current_setting('test.inv')::uuid); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: stranger accepted'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.create_invite(gen_random_uuid(), 'x@example.ca', 'tech'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: stranger created an invite'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform * from public.company_members((select company_id from public.invitations limit 1)); exception when others then ok := true; end;
  if exists(select 1 from public.members where user_id = auth.uid()) then raise exception 'FAIL: stranger became a member'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform 1 from private.user_emails; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: user emails readable'; end if;
end $$;
reset role;

-- invited tech: sees own invite, accepts once, becomes a tech
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select set_config('test.email', 'newtech@example.ca', false);
set role authenticated;
do $$ begin if (select count(*) from public.invitations) <> 1 then raise exception 'FAIL: invitee cannot see own invite'; end if; end $$;
select public.accept_invite(current_setting('test.inv')::uuid);
do $$ begin if (select role from public.members where user_id = auth.uid()) <> 'tech' then raise exception 'FAIL: invitee not a tech'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin perform public.accept_invite(current_setting('test.inv')::uuid); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: invite used twice'; end if;
end $$;
-- a tech cannot invite or remove anyone
do $$ declare ok boolean := false; begin
  begin perform public.create_invite((select company_id from public.members where user_id = auth.uid()), 'y@example.ca', 'tech'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: tech created an invite'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.remove_member((select company_id from public.members where user_id = auth.uid()), '00000000-0000-0000-0000-00000000000a'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: tech removed the owner'; end if;
end $$;
reset role;

-- owner: sees the new member with email, cannot invite an existing member, removes the tech
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
set role authenticated;
do $$ begin if not exists(select 1 from public.company_members((select company_id from public.members where user_id = auth.uid())) where email = 'newtech@example.ca') then raise exception 'FAIL: owner cannot list members'; end if; end $$;
do $$ declare ok boolean := false; begin
  begin perform public.create_invite((select company_id from public.members where user_id = auth.uid()), 'newtech@example.ca', 'tech'); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: re-invited an existing member'; end if;
end $$;
do $$ declare ok boolean := false; begin
  begin perform public.remove_member((select company_id from public.members where user_id = auth.uid()), auth.uid()); exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: owner removed self'; end if;
end $$;
select public.remove_member((select company_id from public.members where user_id = auth.uid()), '00000000-0000-0000-0000-0000000000e1');
do $$ begin if exists(select 1 from public.members where user_id = '00000000-0000-0000-0000-0000000000e1') then raise exception 'FAIL: member not removed'; end if; end $$;
reset role;
select 'ALL V8 RLS CHECKS PASSED' as result;
