-- Read-only inventory. Run in an isolated database after the seventh migration.
with clients as (
 select * from pg_roles where rolname in ('anon','authenticated','service_role','rodagem_fuel_rpc')
), functions as (
 select p.*, n.nspname from pg_proc p join pg_namespace n on p.pronamespace=n.oid
 where n.nspname='fuel_private' or (n.nspname='public' and p.proname in
 ('fuel_submit_report','fuel_denounce_observation','fuel_moderate_report'))
), owners as (
 select distinct r.* from pg_roles r join functions f on f.proowner=r.oid
), relevant as (
 select oid,rolname from clients union select oid,rolname from owners
), relations as (
 select c.*,n.nspname from pg_class c join pg_namespace n on c.relnamespace=n.oid
 where n.nspname in ('public','fuel_private') and c.relkind in ('r','S')
)
select jsonb_build_object(
 'version',current_setting('server_version'),'executor',current_user,
 'functions',(select jsonb_agg(jsonb_build_object('signature',f.oid::regprocedure::text,
 'owner',pg_get_userbyid(proowner),'definer',prosecdef,'config',proconfig,'acl',proacl,
 'execute',(select jsonb_object_agg(rolname,has_function_privilege(r.oid,f.oid,'execute')) from relevant r))
 order by f.oid::regprocedure::text) from functions f),
 'owners',(select jsonb_agg(jsonb_build_object('name',rolname,'login',rolcanlogin,'super',rolsuper,
 'bypass',rolbypassrls,'inherit',rolinherit,'createRole',rolcreaterole,'createDb',rolcreatedb,
 'replication',rolreplication) order by rolname) from owners),
 'memberships',(select coalesce(jsonb_agg(jsonb_build_object('member',pg_get_userbyid(member),
 'role',pg_get_userbyid(roleid),'admin',admin_option,'set',set_option,'inherit',inherit_option) order by roleid,member), '[]')
 from pg_auth_members),
 'schemas',(select jsonb_agg(jsonb_build_object('role',r.rolname,'schema',n.nspname,
 'usage',has_schema_privilege(r.oid,n.oid,'usage'),'create',has_schema_privilege(r.oid,n.oid,'create')) order by r.rolname,n.nspname)
 from relevant r cross join pg_namespace n where n.nspname in ('auth','public','fuel_private')),
 'relations',(select jsonb_agg(jsonb_build_object('name',c.oid::regclass::text,'role',r.rolname,
 'owner',pg_get_userbyid(c.relowner),'acl',c.relacl,'rls',c.relrowsecurity,'force',c.relforcerowsecurity,
 'effective',(select jsonb_object_agg(priv,case when c.relkind='S' then has_sequence_privilege(r.oid,c.oid,priv)
 else has_table_privilege(r.oid,c.oid,priv) end) from unnest(case when c.relkind='S' then
 array['usage','select','update'] else array['select','insert','update','delete','truncate','references','trigger'] end) as priv)) order by c.oid,r.rolname)
 from relations c cross join relevant r),
 'defaults',(select jsonb_agg(jsonb_build_object('owner',pg_get_userbyid(defaclrole),'schema',
 case when defaclnamespace=0 then '*' else defaclnamespace::regnamespace::text end,
 'kind',defaclobjtype,'acl',defaclacl) order by defaclrole,defaclnamespace,defaclobjtype) from pg_default_acl)
);
