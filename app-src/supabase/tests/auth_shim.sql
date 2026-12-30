-- Minimal stand-in for Supabase's auth schema and roles so the migration can be tested on plain Postgres.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
-- auth.jwt(): sub from the test user, aal from test.aal (default aal2 so older suites run as fully signed-in users)
create function auth.jwt() returns jsonb language sql stable as
$$ select jsonb_build_object('sub', current_setting('request.jwt.claim.sub', true),
                             'aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal2'),
                             'email', nullif(current_setting('test.email', true), '')) $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.jwt() to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
