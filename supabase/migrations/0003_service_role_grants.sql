-- New Supabase projects no longer grant table privileges to service_role by
-- default. The server-only admin client (admin panel, account deletion, signup
-- gate) needs full access; service_role bypasses RLS but still needs grants.
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;
