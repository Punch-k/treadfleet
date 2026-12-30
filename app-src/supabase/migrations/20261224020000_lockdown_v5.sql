-- TreadFleet v5: anonymous visitors get no table access at all (defence in depth on top of row-level security).
-- Supabase grants every new public table to anon by default; take that back for every TreadFleet table and for
-- tables created later. The website's pilot form table (pilot_applications) keeps its own grants.
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r','v','m') and c.relname <> 'pilot_applications' loop
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
-- helper functions are for signed-in users only
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke execute on function %s from anon, public', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
