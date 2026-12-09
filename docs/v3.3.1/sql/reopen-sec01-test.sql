-- Only in a disposable fixture after a separately approved closure rehearsal.
-- Lock the gate before granting wrappers. Abort if the private boundary changed.
begin;
select singleton from fuel_private.settings where singleton for update;
do $$
begin
 if not exists(select from fuel_private.settings where singleton and not community_enabled)
 or exists(select from pg_roles r where r.rolname in ('anon','authenticated')
 and (has_schema_privilege(r.oid,'fuel_private','usage') or exists
 (select from pg_proc p where p.pronamespace='fuel_private'::regnamespace
 and has_function_privilege(r.oid,p.oid,'execute')))) then
   raise exception 'Closure or private privileges differ from approved baseline';
 end if;
end $$;
grant execute on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),
 public.fuel_denounce_observation(uuid,uuid,text),
 public.fuel_moderate_report(uuid,uuid,bigint,text,text) to authenticated;
update fuel_private.settings set community_enabled=true where singleton;
commit;
