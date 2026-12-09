-- SEC-01: apply only to authorized isolated staging until separately approved.
-- Public API signatures, UID checks and all private writer bodies remain intact.
begin;
do $$
begin
 if not exists(select 1 from pg_roles where rolname='rodagem_fuel_rpc') then
  create role rodagem_fuel_rpc nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
 end if;
 if exists(select 1 from pg_roles where rolname='rodagem_fuel_rpc' and (rolcanlogin or rolsuper or rolcreatedb or rolcreaterole or rolinherit or rolreplication or rolbypassrls))
 or exists(select 1 from pg_auth_members where roleid=(select oid from pg_roles where rolname='rodagem_fuel_rpc') or member=(select oid from pg_roles where rolname='rodagem_fuel_rpc')) then
  raise exception 'Unexpected preexisting RPC role privileges/memberships; manual review required';
 end if;
end $$;
grant usage on schema public,auth,fuel_private to rodagem_fuel_rpc;
grant execute on function auth.uid() to rodagem_fuel_rpc;
grant execute on function fuel_private.submit_report(uuid,text,text,bigint,timestamptz,boolean),fuel_private.denounce_report(uuid,text),fuel_private.moderate_report(uuid,bigint,text,text) to rodagem_fuel_rpc;
-- Temporary CREATE is required by PostgreSQL when transferring function ownership.
grant create on schema public to rodagem_fuel_rpc;
alter function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean) security definer;
alter function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean) owner to rodagem_fuel_rpc;
alter function public.fuel_denounce_observation(uuid,uuid,text) security definer;
alter function public.fuel_denounce_observation(uuid,uuid,text) owner to rodagem_fuel_rpc;
alter function public.fuel_moderate_report(uuid,uuid,bigint,text,text) security definer;
alter function public.fuel_moderate_report(uuid,uuid,bigint,text,text) owner to rodagem_fuel_rpc;
revoke create on schema public from rodagem_fuel_rpc;
revoke all on schema fuel_private from public,anon,authenticated;
revoke all on all functions in schema fuel_private from public,anon,authenticated;
-- Global PUBLIC defaults cannot be subtracted by a per-schema REVOKE.
-- This affects future functions created by this migration owner only; explicitly
-- grant every intended API. Other owners must be reviewed separately in staging.
alter default privileges revoke execute on functions from public,anon,authenticated;
alter default privileges in schema fuel_private revoke execute on functions from public,anon,authenticated;
revoke all on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),public.fuel_denounce_observation(uuid,uuid,text),public.fuel_moderate_report(uuid,uuid,bigint,text,text) from public,anon;
grant execute on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),public.fuel_denounce_observation(uuid,uuid,text),public.fuel_moderate_report(uuid,uuid,bigint,text,text) to authenticated;
commit;
