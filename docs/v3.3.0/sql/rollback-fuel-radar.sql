-- NON-DESTRUCTIVE operational closure. Prepare/review before any authorized deployment.
-- Never executes automatically. Production requires separate owner authorization.
-- Preserve stations, observations, imports, reports, moderation history and all
-- original financial/company tables. No DROP/TRUNCATE/DELETE or original ACL changes.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
update public.fuel_data_sources set published=false;
update fuel_private.settings set community_enabled=false where singleton;
revoke execute on function public.fuel_submit_report(uuid,uuid,text,text,bigint,timestamptz,boolean),
 public.fuel_denounce_observation(uuid,uuid,text),public.fuel_moderate_report(uuid,uuid,bigint,text,text)
 from public,anon,authenticated;
revoke execute on function fuel_private.submit_report(uuid,text,text,bigint,timestamptz,boolean),
 fuel_private.denounce_report(uuid,text),fuel_private.moderate_report(uuid,bigint,text,text)
 from public,anon,authenticated;
commit;
-- Also disable the frontend feature flag and deploy with a new cache identifier,
-- only after explicit approval. The read RPC remains available and returns no
-- published rows. Previously cached public copies require separate cache policy.
-- Resuming needs a reviewed redeployment/grant and individual source publication;
-- never set every source licensed/published automatically.
