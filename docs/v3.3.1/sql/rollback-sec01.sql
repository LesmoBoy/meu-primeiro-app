-- Safe closure, not restoration of the previous excessive private privileges.
-- Execute only in separately authorized staging/production change control.
begin;
update fuel_private.settings set community_enabled=false where singleton;
revoke execute on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),public.fuel_denounce_observation(uuid,uuid,text),public.fuel_moderate_report(uuid,uuid,bigint,text,text) from authenticated,anon,public;
commit;
-- Keep all data/history, RLS, private ACL restrictions, restricted role and
-- safe defaults. The previous frontend remains ABI-compatible with unchanged
-- public signatures. Reopening/reverting ownership requires a reviewed plan;
-- never automatically regrant private USAGE/EXECUTE or PUBLIC defaults.
